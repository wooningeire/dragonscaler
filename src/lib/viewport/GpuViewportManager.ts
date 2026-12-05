import { onMount } from "svelte";
import type { Character } from "../character/Character.svelte";
import type { CharacterImage } from "../character/CharacterImage.svelte";
import type { Camera } from "./Camera.svelte";
import { GpuCharacterRenderManager } from "./character-render/GpuCharacterRenderManager";

export class GpuViewportManager {
    private readonly canvas: HTMLCanvasElement;
    private readonly device: GPUDevice;
    private readonly context: GPUCanvasContext;
    private readonly format: GPUTextureFormat;
    private readonly sampler: GPUSampler;
    private readonly textureBindGroupLayout: GPUBindGroupLayout;
    private readonly placeholder: GPUBindGroup;
    private readonly imageTextures = new WeakMap<File, Promise<GPUBindGroup>>();
    private drawVersion = 0;
    private configuredWidthPx = 0;
    private configuredHeightPx = 0;

    private readonly characterRenderManager: GpuCharacterRenderManager;
    private depthTexture: GPUTexture;

    private constructor({
        canvas,
        device,
        format,
        context,
    }: {
        canvas: HTMLCanvasElement,
        device: GPUDevice,
        format: GPUTextureFormat,
        context: GPUCanvasContext,
    }) {
        this.canvas = canvas;
        this.device = device;
        this.format = format;
        this.context = context;
        this.sampler = device.createSampler({
            magFilter: "nearest",
            minFilter: "nearest",
        });

        this.textureBindGroupLayout = device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: GPUShaderStage.FRAGMENT,
                    sampler: {type: "filtering"},
                },
                {
                    binding: 1,
                    visibility: GPUShaderStage.FRAGMENT,
                    texture: {sampleType: "float"},
                },
            ],
        });
        this.placeholder = this.createTextureBindGroup(null);


        this.characterRenderManager = new GpuCharacterRenderManager({
            context,
            device,
            format,
            textureBindGroupLayout: this.textureBindGroupLayout,
        });

        this.depthTexture = this.device.createTexture({
            size: [this.canvas.width, this.canvas.height],
            format: "depth32float",
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
    }

    static mount({
        getCanvas,
    }: {
        getCanvas: () => HTMLCanvasElement,
    }): Promise<GpuViewportManager> {
        return new Promise(resolve => {
            onMount(() => {
                let renderer: GpuViewportManager | null = null;

                (async () => {
                    if (navigator.gpu === undefined) return null;

                    const adapter = await navigator.gpu.requestAdapter();
                    if (adapter === null) return null;

                    const canvas = getCanvas();
                    const context = canvas.getContext("webgpu") as GPUCanvasContext | null;
                    if (context === null) return null;

                    const device = await adapter.requestDevice();

                    const format = navigator.gpu.getPreferredCanvasFormat();

                    context.configure({
                        device,
                        format,
                        alphaMode: "premultiplied",
                    });

                    renderer = new GpuViewportManager({
                        canvas,
                        device,
                        format,
                        context,
                    });

                    resolve(renderer);
                })();

                return () => {
                    renderer?.destroy();
                };
            });
        });
    }

    destroy() {
        this.characterRenderManager.destroy();
        this.depthTexture.destroy();
        this.context.unconfigure();
        this.device.destroy();
    }

    resize({
        camera,
    }: {
        camera: Camera,
    }) {
        const {width: widthPx, height: heightPx} = camera.viewportDimsPx;

        const pixelRatio = devicePixelRatio;
        const canvasWidthPx = Math.max(1, Math.round(widthPx * pixelRatio));
        const canvasHeightPx = Math.max(1, Math.round(heightPx * pixelRatio));

        if (this.configuredWidthPx === canvasWidthPx && this.configuredHeightPx === canvasHeightPx) return;


        this.canvas.width = canvasWidthPx;
        this.canvas.height = canvasHeightPx;
        this.configuredWidthPx = canvasWidthPx;
        this.configuredHeightPx = canvasHeightPx;

        this.context.configure({
            device: this.device,
            format: this.format,
            alphaMode: "premultiplied",
        });


        this.depthTexture.destroy();
        this.depthTexture = this.device.createTexture({
            size: [this.canvas.width, this.canvas.height],
            format: "depth32float",
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
    }

    async draw({
        camera,
        character,
        positionX,
    }: {
        camera: Camera,
        character: Character,
        positionX: number,
    }) {
        const version = ++this.drawVersion;
        const viewProjMat = camera.viewProjMat;
        let quad = null;
        if (character !== undefined && positionX !== undefined) {
            const {anchor, image, scaleFac: height, viewportWidth: width} = character;
            const top = (1 - anchor.y) * height;
            if (
                Number.isFinite(positionX)
                && Number.isFinite(top)
                && Number.isFinite(width) && width > 0
                && Number.isFinite(height) && height > 0
            ) {
                const textureBindGroup = await this.getCharacterTextureBindGroup(image);
                if (version !== this.drawVersion) return;

                quad = {
                    rect: {x: positionX, y: top, width, height},
                    textureBindGroup,
                    flipX: image?.flippedHorizontally ?? false,
                };
            }
        }

        const commandEncoder = this.device.createCommandEncoder({
            label: "command encoder",
        });

        this.characterRenderManager.draw({
            viewProjMat,
            quad,
            commandEncoder,
            viewportDepthTextureView: this.depthTexture.createView(),
        });
        this.device.queue.submit([commandEncoder.finish()]);
    }

    private getCharacterTextureBindGroup(image: CharacterImage | null) {
        if (image === null) return this.placeholder;

        const cachedBindGroup = this.imageTextures.get(image.file);
        if (cachedBindGroup !== undefined) return cachedBindGroup;

        const bindGroup = createImageBitmap(image.file)
            .then(bitmap => {
                try {
                    return this.createTextureBindGroup(bitmap);
                } finally {
                    bitmap.close();
                }
            })
            .catch(() => this.placeholder);

        this.imageTextures.set(image.file, bindGroup);
        return bindGroup;
    }

    private createTextureBindGroup(source: ImageBitmap | null) {
        const size = {
            width: source?.width ?? 1,
            height: source?.height ?? 1,
        };
        const texture = this.device.createTexture({
            size,
            format: "rgba8unorm",
            usage:
                GPUTextureUsage.TEXTURE_BINDING
                | GPUTextureUsage.COPY_DST
                | GPUTextureUsage.RENDER_ATTACHMENT,
        });

        if (source === null) {
            this.device.queue.writeTexture(
                {texture},
                new Uint8Array([230, 230, 230, 255]),
                {bytesPerRow: 4},
                size,
            );
        } else {
            this.device.queue.copyExternalImageToTexture(
                {source},
                {texture},
                size,
            );
        }

        return this.device.createBindGroup({
            layout: this.textureBindGroupLayout,
            entries: [
                {
                    binding: 0,
                    resource: this.sampler,
                },
                {
                    binding: 1,
                    resource: texture.createView(),
                },
            ],
        });
    }
}

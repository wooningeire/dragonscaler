import { onMount } from "svelte";
import type { Character } from "../character/Character.svelte";
import type { Camera } from "./Camera.svelte";
import { GpuCharacterRenderManager } from "./character-render/GpuCharacterRenderManager";
import { GpuCharacterTexturesManager } from "./character-textures/GpuCharacterTexturesManager";
import { GpuUniformsManager } from "./uniforms/GpuUniformsManager";
import { GpuViewportOverlaysRenderManager } from "./viewport-gridlines/GpuViewportGridlinesRenderManager";

export class GpuViewportManager {
    private readonly canvas: HTMLCanvasElement;
    private readonly device: GPUDevice;
    private readonly context: GPUCanvasContext;
    private readonly format: GPUTextureFormat;
    private drawVersion = 0;
    private configuredWidthPx = 0;
    private configuredHeightPx = 0;

    private readonly uniformsManager: GpuUniformsManager;
    private readonly characterTexturesManager: GpuCharacterTexturesManager;
    private readonly characterRenderManager: GpuCharacterRenderManager;
    private readonly overlaysRenderManager: GpuViewportOverlaysRenderManager;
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

        const uniformsManager = new GpuUniformsManager({device});
        this.uniformsManager = uniformsManager;

        const characterTexturesManager = new GpuCharacterTexturesManager({device});
        this.characterTexturesManager = characterTexturesManager;

        this.characterRenderManager = new GpuCharacterRenderManager({
            device,
            format,
            textureBindGroupLayout: characterTexturesManager.textureBindGroupLayout,
            uniformsBindGroupLayout: uniformsManager.uniformsBindGroupLayout,
        });
        this.overlaysRenderManager = new GpuViewportOverlaysRenderManager({
            device,
            format,
            uniformsBindGroupLayout: uniformsManager.uniformsBindGroupLayout,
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
        this.uniformsManager.destroy();
        this.characterRenderManager.destroy();
        this.characterTexturesManager.destroy();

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

    draw({
        camera,
        characters,
        accentSilhouetteFac,
    }: {
        camera: Camera,
        characters: Character[],
        accentSilhouetteFac: number,
    }) {
        const version = ++this.drawVersion;

        const commandEncoder = this.device.createCommandEncoder({
            label: "command encoder",
        });

        this.uniformsManager.writeViewport({
            camera,
            accentSilhouetteFac,
        });
        
        const viewportDepthTextureView = this.depthTexture.createView();
        const renderPassEncoder = commandEncoder.beginRenderPass({
            label: "character diffuse render pass",

            colorAttachments: [
                {
                    loadOp: "clear",
                    storeOp: "store",
                    view: this.context.getCurrentTexture().createView(),
                },
            ],

            depthStencilAttachment: {
                depthClearValue: 1,
                depthLoadOp: "clear",
                depthStoreOp: "store",
                view: viewportDepthTextureView,
            },
        });

        renderPassEncoder.setPipeline(this.characterRenderManager.pipeline);
        renderPassEncoder.setVertexBuffer(0, this.characterRenderManager.vertBuffer);

        renderPassEncoder.setBindGroup(0, this.uniformsManager.uniformsBindGroup);

        for (const character of characters) {
            const modelMat = character.modelMat;
            if (modelMat === null) continue;

            const textureBindings = this.characterTexturesManager.getOrCreateCharacterTextureBindings(character);
            if (version !== this.drawVersion) return;

            this.device.queue.writeBuffer(textureBindings.characterUniformsBuffer, 0, modelMat);
            this.device.queue.writeBuffer(textureBindings.characterUniformsBuffer, 76, new Float32Array([character.sortingAltitude]));

            this.characterRenderManager.draw({
                textureBindings,
                renderPassEncoder,
            });
        }

        this.overlaysRenderManager.draw({
            renderPassEncoder,
            uniformsBindGroup: this.uniformsManager.uniformsBindGroup,
        });
        renderPassEncoder.end();

        this.device.queue.submit([commandEncoder.finish()]);
    }
}

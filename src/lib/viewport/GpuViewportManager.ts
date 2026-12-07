import { onMount } from "svelte";
import type { Character } from "../character/Character.svelte";
import type { Camera } from "./Camera.svelte";
import { GpuCharacterRenderManager } from "./character-render/GpuCharacterRenderManager";
import { GpuCharacterTexturesManager } from "./character-textures/GpuCharacterTexturesManager";
import { GpuUniformsManager } from "./uniforms/GpuUniformsManager";
import { mat4 } from "wgpu-matrix";
import type { Dimensions } from "#lib/character/CharacterImage.svelte.ts";
import type { Point } from "#lib/character/measurement/Point.ts";
import type { GpuCharacterBindings } from "./character-textures/GpuCharacterBindings.svelte";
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
        positionsX,
        accentSilhouetteFac,
    }: {
        camera: Camera,
        characters: Character[],
        positionsX: number[],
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

        for (let i = 0; i < characters.length; i++) {
            const character = characters[i];
            const positionX = positionsX[i];


            let quad: {
                rect: Point & Dimensions,
                textureBindings: GpuCharacterBindings,
                flipX: boolean,
            } | null = null;

            const {anchor, image, scaleFac: height, viewportWidth: width} = character;
            const top = (1 - anchor.y) * height;
            if (
                Number.isFinite(positionX)
                && Number.isFinite(top)
                && Number.isFinite(width) && width > 0
                && Number.isFinite(height) && height > 0
            ) {
                const textureBindings = this.characterTexturesManager.getOrCreateCharacterTextureBindings(character);
                if (version !== this.drawVersion) return;

                quad = {
                    rect: {x: positionX, y: top, width, height},
                    textureBindings,
                    flipX: image?.flippedHorizontally ?? false,
                };
            }

            if (quad !== null) {
                const {x, y, width, height} = quad.rect;

                const modelMat = mat4.identity();
                if (quad.flipX) {
                    mat4.translate(modelMat, [x + width, y, 0], modelMat);
                    mat4.scale(modelMat, [-width, -height, 1], modelMat);
                }
                else {
                    mat4.translate(modelMat, [x, y, 0], modelMat);
                    mat4.scale(modelMat, [width, -height, 1], modelMat);
                }

                this.device.queue.writeBuffer(quad.textureBindings.characterUniformsBuffer, 0, modelMat);
                this.device.queue.writeBuffer(quad.textureBindings.characterUniformsBuffer, 76, new Float32Array([character.sortingAltitude]));
                
                this.characterRenderManager.draw({
                    quad,
                    renderPassEncoder,
                });
            }
            
        }

        this.overlaysRenderManager.draw({
            renderPassEncoder,
            uniformsBindGroup: this.uniformsManager.uniformsBindGroup,
        });
        renderPassEncoder.end();

        this.device.queue.submit([commandEncoder.finish()]);
    }
}

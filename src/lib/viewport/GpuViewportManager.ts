import { onDestroy, onMount } from "svelte";
import type { CharacterRenderFrame } from "./characterRenderModel";
import {
    CAMERA_UNIFORM_BYTE_COUNT,
    CAMERA_UNIFORM_FLOAT_COUNT,
    GPU_BUFFER_USAGE,
    LINE_VERTEX_FLOAT_COUNT,
    TRANSPARENT_CLEAR_COLOR,
} from "./webgpu/constants";
import { drawFrameContent } from "./webgpu/frameContentRenderer";
import {
    buildCharacterLineVertices,
    buildGridLineVertices,
} from "./webgpu/lineGeometry";
import { WebGpuLineRenderer as GpuLineRenderer } from "./webgpu/GpuLineRenderer";
import {
    characterLabelTextSpec,
    gridlineTextSpec,
    loadTextFonts,
} from "./webgpu/nameplateLayout";
import {
    createWebGpuPipelines,
} from "./webgpu/pipelines";
import { GpuQuadPipelineManager } from "./webgpu/GpuQuadPipelineManager";
import { WebGpuTextureResources as GpuTextureResources } from "./webgpu/GpuTextureResources";
import type { LineVertexRange } from "./webgpu/types";

export {
    characterLabelPanelRectPx,
    characterLabelRectPx,
    characterLabelScale,
    characterLabelTextureSizePx,
} from "./webgpu/nameplateLayout";
export {
    drawCharacterImageQuads,
    drawFrameContent,
} from "./webgpu/frameContentRenderer";
export type { TextureSizePx } from "./webgpu/types";

export class GpuViewportManager {
    private readonly canvas: HTMLCanvasElement;
    private readonly device: GPUDevice;
    private readonly context: GPUCanvasContext;
    private readonly format: GPUTextureFormat;
    private readonly cameraBuffer: GPUBuffer;
    private readonly quadRenderer: GpuQuadPipelineManager;
    private readonly gridQuadRenderer: GpuQuadPipelineManager;
    private readonly outlineQuadRenderer: GpuQuadPipelineManager;
    private readonly dropShadowQuadRenderer: GpuQuadPipelineManager;
    private readonly gridLineRenderer: GpuLineRenderer;
    private readonly lineRenderer: GpuLineRenderer;
    private readonly textureResources: GpuTextureResources;
    private configuredWidthPx = 0;
    private configuredHeightPx = 0;
    private destroyed = false;

    private constructor({
        canvas,
        device,
        format,
        context,
        cameraBuffer,
        quadRenderer,
        gridQuadRenderer,
        outlineQuadRenderer,
        dropShadowQuadRenderer,
        gridLineRenderer,
        lineRenderer,
        textureResources,
    }: {
        canvas: HTMLCanvasElement,
        device: GPUDevice,
        format: GPUTextureFormat,
        context: GPUCanvasContext,
        cameraBuffer: GPUBuffer,
        quadRenderer: GpuQuadPipelineManager,
        gridQuadRenderer: GpuQuadPipelineManager,
        outlineQuadRenderer: GpuQuadPipelineManager,
        dropShadowQuadRenderer: GpuQuadPipelineManager,
        gridLineRenderer: GpuLineRenderer,
        lineRenderer: GpuLineRenderer,
        textureResources: GpuTextureResources,
    }) {
        this.canvas = canvas;
        this.device = device;
        this.format = format;
        this.context = context;
        this.cameraBuffer = cameraBuffer;
        this.quadRenderer = quadRenderer;
        this.gridQuadRenderer = gridQuadRenderer;
        this.outlineQuadRenderer = outlineQuadRenderer;
        this.dropShadowQuadRenderer = dropShadowQuadRenderer;
        this.gridLineRenderer = gridLineRenderer;
        this.lineRenderer = lineRenderer;
        this.textureResources = textureResources;
    }

    static mount({
        getCanvas,
    }: {
        getCanvas: () => HTMLCanvasElement,
    }): Promise<GpuViewportManager> {
        return new Promise(resolve => {
            let renderer: GpuViewportManager | null = null;

            onMount(async () => {
                const canvas = getCanvas();
                if (navigator.gpu === undefined) return null;

                const adapter = await navigator.gpu.requestAdapter();
                if (adapter === null) return null;


                const context = canvas.getContext("webgpu") as GPUCanvasContext | null;
                if (context === null) return null;

                const device = await adapter.requestDevice();

                const format = navigator.gpu.getPreferredCanvasFormat();

                const sampler = device.createSampler({
                    magFilter: "nearest",
                    minFilter: "nearest",
                });
                const pipelines = createWebGpuPipelines(
                    device,
                    format,
                );
                const cameraBuffer = device.createBuffer({
                    size: CAMERA_UNIFORM_BYTE_COUNT,
                    usage: GPU_BUFFER_USAGE.uniform | GPU_BUFFER_USAGE.copyDst,
                });
                const cameraBindGroup = device.createBindGroup({
                    layout: pipelines.cameraBindGroupLayout,
                    entries: [{
                        binding: 0,
                        resource: {buffer: cameraBuffer},
                    }],
                });
                const quadRenderer = new GpuQuadPipelineManager(
                    device,
                    pipelines.quadPipeline,
                    cameraBindGroup,
                );
                const gridQuadRenderer = new GpuQuadPipelineManager(
                    device,
                    pipelines.gridQuadPipeline,
                    cameraBindGroup,
                );
                const outlineQuadRenderer = new GpuQuadPipelineManager(
                    device,
                    pipelines.outlineQuadPipeline,
                    cameraBindGroup,
                );
                const dropShadowQuadRenderer = new GpuQuadPipelineManager(
                    device,
                    pipelines.dropShadowQuadPipeline,
                    cameraBindGroup,
                );
                const gridLineRenderer = new GpuLineRenderer(
                    device,
                    pipelines.gridLinePipeline,
                    cameraBindGroup,
                );
                const lineRenderer = new GpuLineRenderer(
                    device,
                    pipelines.linePipeline,
                    cameraBindGroup,
                );
                const textureResources = new GpuTextureResources(
                    device,
                    pipelines.quadPipeline,
                    sampler,
                    devicePixelRatio,
                );

                await loadTextFonts();

                renderer = new GpuViewportManager({
                    canvas,
                    device,
                    format,
                    context,
                    cameraBuffer,
                    quadRenderer,
                    gridQuadRenderer,
                    outlineQuadRenderer,
                    dropShadowQuadRenderer,
                    gridLineRenderer,
                    lineRenderer,
                    textureResources,
                });

                resolve(renderer);
            });

            onDestroy(() => {
                renderer?.destroy();
            });
        });
    }

    destroy() {
        this.destroyed = true;
        this.gridLineRenderer?.destroy();
        this.lineRenderer?.destroy();
        this.quadRenderer?.destroy();
        this.gridQuadRenderer?.destroy();
        this.outlineQuadRenderer?.destroy();
        this.dropShadowQuadRenderer?.destroy();
        this.textureResources?.destroy();
        this.cameraBuffer.destroy();
        this.context?.unconfigure?.();
        this.device?.destroy();
        this.configuredWidthPx = 0;
        this.configuredHeightPx = 0;
    }

    async draw(frame: CharacterRenderFrame) {
        if (this.destroyed) return;

        if (frame.widthPx <= 0 || frame.heightPx <= 0) return;


        const canvasWidthPx = Math.max(1, Math.round(frame.widthPx * devicePixelRatio));
        const canvasHeightPx = Math.max(1, Math.round(frame.heightPx * devicePixelRatio));

        if (
            this.configuredWidthPx !== canvasWidthPx
            || this.configuredHeightPx !== canvasHeightPx
        ) {
            this.canvas.width = canvasWidthPx;
            this.canvas.height = canvasHeightPx;
            this.configuredWidthPx = canvasWidthPx;
            this.configuredHeightPx = canvasHeightPx;

            this.context.configure({
                device: this.device,
                format: this.format,
                alphaMode: "premultiplied",
            });
        }


        const textureResources = this.textureResources;
        const quadRenderer = this.quadRenderer;
        const gridQuadRenderer = this.gridQuadRenderer;
        const outlineQuadRenderer = this.outlineQuadRenderer;
        const dropShadowQuadRenderer = this.dropShadowQuadRenderer;
        const gridLineRenderer = this.gridLineRenderer;
        const lineRenderer = this.lineRenderer;
        const characterTextures = await Promise.all(
            frame.items.map(item => textureResources.getCharacterTextureResource(item.image)),
        );
        const gridLabelTextures = await Promise.all(
            frame.gridlines
                .filter(gridline => gridline.orientation === "y" && gridline.weight !== "light")
                .map(gridline => textureResources.getTextTexture(gridlineTextSpec(gridline))),
        );
        const characterLabelTextures = await Promise.all(
            frame.items.map(item => {
                if (item.labelOpacity < 0.02) return Promise.resolve(null);

                return textureResources.getTextTexture(characterLabelTextSpec(
                    item,
                    avatarUrl => textureResources.getAvatarBitmap(avatarUrl),
                ));
            }),
        );

        const cameraUniforms = new Float32Array(CAMERA_UNIFORM_FLOAT_COUNT);
        cameraUniforms.set(frame.viewProjMat, 0);
        cameraUniforms.set(frame.screenToClipMat, 16);
        this.device.queue.writeBuffer(this.cameraBuffer, 0, cameraUniforms);

        const gridLineVertices = buildGridLineVertices(frame);
        const characterLineVertices = buildCharacterLineVertices(frame);
        const gridLineRange: LineVertexRange = {
            firstVertex: 0,
            vertexCount: gridLineVertices.length / LINE_VERTEX_FLOAT_COUNT,
        };
        const characterLineRange: LineVertexRange = {
            firstVertex: 0,
            vertexCount: characterLineVertices.length / LINE_VERTEX_FLOAT_COUNT,
        };
        if (gridLineVertices.length > 0) {
            gridLineRenderer.writeVertices(gridLineVertices);
        }
        if (characterLineVertices.length > 0) {
            lineRenderer.writeVertices(characterLineVertices);
        }

        const encoder = this.device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
            colorAttachments: [
                {
                    view: this.context.getCurrentTexture().createView(),
                    clearValue: TRANSPARENT_CLEAR_COLOR,
                    loadOp: "clear",
                    storeOp: "store",
                },
            ],
        });

        drawFrameContent({
            pass,
            frame,
            characterTextures,
            gridLabelTextures,
            characterLabelTextures,
            quadRenderer,
            gridQuadRenderer,
            outlineQuadRenderer,
            dropShadowQuadRenderer,
            gridLineRenderer,
            lineRenderer,
            gridLineRange,
            characterLineRange,
            pixelRatio: devicePixelRatio,
            quadIndex: 0,
            outlineQuadIndex: 0,
            dropShadowQuadIndex: 0,
        });

        pass.end();
        this.device.queue.submit([encoder.finish()]);
    }
}

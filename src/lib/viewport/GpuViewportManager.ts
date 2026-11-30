import { onMount } from "svelte";
import type { CharacterImage } from "../character/CharacterImage.svelte";
import type { Point } from "../character/measurement/Point";
import type { CharacterRenderFrame, Rect, RectPx } from "./characterRenderModel";
import {
    CAMERA_UNIFORM_BYTE_COUNT,
    CAMERA_UNIFORM_FLOAT_COUNT,
    CENTER_FILL_COLOR,
    GPU_BUFFER_USAGE,
    GPU_SHADER_STAGE,
    GPU_TEXTURE_USAGE,
    GRIDLINE_LIGHT_COLOR,
    GRIDLINE_STRONG_COLOR,
    IMAGE_TINT,
    LINE_VERTEX_BYTE_COUNT,
    LINE_VERTEX_FLOAT_COUNT,
    PLACEHOLDER_COLOR,
    QUAD_UNIFORM_BYTE_COUNT,
    QUAD_VERTEX_COUNT,
    TRANSPARENT_CLEAR_COLOR,
    type ColorRgba,
} from "./webgpu/constants";
import lineShaderCode from "./webgpu/shaders/line.wgsl?raw";
import quadShaderCode from "./webgpu/shaders/quad.wgsl?raw";
import { nextPowerOfTwo, withOpacity } from "./webgpu/utils";

type TextureResource = {
    texture: GPUTexture,
    bindGroup: GPUBindGroup,
};

type LabelTexture = TextureResource & {
    widthPx: number,
    heightPx: number,
};

const LABEL_CACHE_LIMIT = 256;

export class GpuViewportManager {
    private readonly canvas: HTMLCanvasElement;
    private readonly device: GPUDevice;
    private readonly context: GPUCanvasContext;
    private readonly format: GPUTextureFormat;
    private readonly cameraBuffer: GPUBuffer;
    private readonly pipelines: WebGpuPipelines;
    private readonly cameraBindGroup: GPUBindGroup;
    private readonly sampler: GPUSampler;
    private readonly placeholder: TextureResource;
    private readonly imageTextures = new WeakMap<File, Promise<TextureResource>>();
    private readonly labelTextures = new Map<string, LabelTexture>();
    private readonly quadUniforms: {
        buffer: GPUBuffer,
        bindGroup: GPUBindGroup,
    }[] = [];
    private lineBuffer: GPUBuffer | null = null;
    private drawVersion = 0;
    private configuredWidthPx = 0;
    private configuredHeightPx = 0;
    private destroyed = false;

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
        this.pipelines = createWebGpuPipelines(
            device,
            format,
        );
        this.cameraBuffer = device.createBuffer({
            size: CAMERA_UNIFORM_BYTE_COUNT,
            usage: GPU_BUFFER_USAGE.uniform | GPU_BUFFER_USAGE.copyDst,
        });
        this.cameraBindGroup = device.createBindGroup({
            layout: this.pipelines.cameraBindGroupLayout,
            entries: [{
                binding: 0,
                resource: {buffer: this.cameraBuffer},
            }],
        });
        this.placeholder = this.createTexture(null);
    }

    static mount({
        getCanvas,
    }: {
        getCanvas: () => HTMLCanvasElement,
    }): Promise<GpuViewportManager> {
        return new Promise((resolve, reject) => {
            onMount(() => {
                let mounted = true;
                let renderer: GpuViewportManager | null = null;

                GpuViewportManager.create(getCanvas()).then(viewport => {
                    if (!mounted) {
                        viewport?.destroy();
                        return;
                    }
                    if (viewport === null) return;

                    renderer = viewport;
                    resolve(viewport);
                }, reject);

                return () => {
                    mounted = false;
                    renderer?.destroy();
                };
            });
        });
    }

    private static async create(canvas: HTMLCanvasElement) {
        if (navigator.gpu === undefined) return null;

        const adapter = await navigator.gpu.requestAdapter();
        if (adapter === null) return null;


        const context = canvas.getContext("webgpu") as GPUCanvasContext | null;
        if (context === null) return null;

        await loadGridlineFont();
        const device = await adapter.requestDevice();

        const format = navigator.gpu.getPreferredCanvasFormat();

        return new GpuViewportManager({
            canvas,
            device,
            format,
            context,
        });
    }

    destroy() {
        if (this.destroyed) return;

        this.destroyed = true;
        if (this.configuredWidthPx > 0) this.context.unconfigure();
        this.device.destroy();
        this.configuredWidthPx = 0;
        this.configuredHeightPx = 0;
    }

    async draw(frame: CharacterRenderFrame) {
        if (this.destroyed) return;
        if (frame.widthPx <= 0 || frame.heightPx <= 0) return;



        this.drawVersion++;
        const version = this.drawVersion;
        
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


        const characterTextures = await Promise.all(
            frame.items.map(item => this.getCharacterTexture(item.image)),
        );
        if (this.destroyed || version !== this.drawVersion) return;

        const gridLabels = frame.gridlines
            .filter(gridline => gridline.orientation === "y" && gridline.weight !== "light")
            .map(gridline => ({
                offsetPx: gridline.offsetPx,
                texture: this.getLabelTexture(gridline.coordMeters, devicePixelRatio),
            }));

        const cameraUniforms = new Float32Array(CAMERA_UNIFORM_FLOAT_COUNT);
        cameraUniforms.set(frame.viewProjMat, 0);
        cameraUniforms.set(frame.screenToClipMat, 16);
        this.device.queue.writeBuffer(this.cameraBuffer, 0, cameraUniforms);

        const {vertices, anchorVertexCount} = buildLineVertices(frame);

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

        pass.setPipeline(this.pipelines.quadPipeline);
        for (const [index, item] of frame.items.entries()) {
            this.drawTextureQuad(
                pass,
                index,
                item.quadMeters,
                characterTextures[index],
                withOpacity(item.image === null ? PLACEHOLDER_COLOR : IMAGE_TINT, item.opacity),
                {
                    worldSpace: true,
                    flipX: item.flippedHorizontally,
                },
            );
        }

        this.drawLines(pass, vertices, anchorVertexCount);

        pass.setPipeline(this.pipelines.gridQuadPipeline);
        for (const [index, {offsetPx, texture}] of gridLabels.entries()) {
            this.drawTextureQuad(
                pass,
                frame.items.length + index,
                {
                    x: 8,
                    y: offsetPx + 8,
                    width: texture.widthPx,
                    height: texture.heightPx,
                },
                texture,
                IMAGE_TINT,
            );
        }

        pass.end();
        this.device.queue.submit([encoder.finish()]);

        for (const [key, label] of this.labelTextures) {
            if (this.labelTextures.size <= LABEL_CACHE_LIMIT) break;
            this.labelTextures.delete(key);
            label.texture.destroy();
        }
    }

    private drawTextureQuad(
        pass: GPURenderPassEncoder,
        index: number,
        rect: Rect,
        texture: TextureResource,
        tint: ColorRgba,
        options: {
            worldSpace?: boolean,
            flipX?: boolean,
        } = {},
    ) {
        let uniform = this.quadUniforms[index];
        if (uniform === undefined) {
            const buffer = this.device.createBuffer({
                size: QUAD_UNIFORM_BYTE_COUNT,
                usage:
                    GPU_BUFFER_USAGE.uniform
                    | GPU_BUFFER_USAGE.copyDst,
            });
            const bindGroup = this.device.createBindGroup({
                layout: this.pipelines.quadPipeline.getBindGroupLayout(0),
                entries: [
                    {
                        binding: 0,
                        resource: {
                            buffer,
                        },
                    },
                ],
            });

            uniform = {buffer, bindGroup};
            this.quadUniforms[index] = uniform;
        }

        const params = new Float32Array([
            Number(options.worldSpace ?? false),
            Number(options.flipX ?? false),
            0,
            0,
            rect.x,
            rect.y,
            rect.width,
            rect.height,
            ...tint,
        ]);
        this.device.queue.writeBuffer(
            uniform.buffer,
            0,
            params,
        );

        pass.setBindGroup(0, uniform.bindGroup);
        pass.setBindGroup(1, texture.bindGroup);
        pass.setBindGroup(2, this.cameraBindGroup);
        pass.draw(QUAD_VERTEX_COUNT);
    }

    private drawLines(
        pass: GPURenderPassEncoder,
        vertices: Float32Array<ArrayBuffer>,
        anchorVertexCount: number,
    ) {
        if (vertices.length === 0) return;

        if (
            this.lineBuffer === null
            || this.lineBuffer.size < vertices.byteLength
        ) {
            this.lineBuffer?.destroy();
            this.lineBuffer = this.device.createBuffer({
                size: nextPowerOfTwo(vertices.byteLength),
                usage:
                    GPU_BUFFER_USAGE.vertex
                    | GPU_BUFFER_USAGE.copyDst,
            });
        }

        this.device.queue.writeBuffer(
            this.lineBuffer,
            0,
            vertices,
        );

        pass.setPipeline(this.pipelines.linePipeline);
        pass.setBindGroup(0, this.cameraBindGroup);
        pass.setVertexBuffer(0, this.lineBuffer);
        pass.draw(anchorVertexCount);

        pass.setPipeline(this.pipelines.gridLinePipeline);
        pass.draw(
            vertices.length / LINE_VERTEX_FLOAT_COUNT - anchorVertexCount,
            1,
            anchorVertexCount,
        );
    }

    private getCharacterTexture(image: CharacterImage | null) {
        if (image === null) return this.placeholder;

        const cachedTexture = this.imageTextures.get(image.file);
        if (cachedTexture !== undefined) return cachedTexture;

        const texture = createImageBitmap(image.file)
            .then(bitmap => {
                try {
                    return this.destroyed ? this.placeholder : this.createTexture(bitmap);
                } finally {
                    bitmap.close();
                }
            })
            .catch(() => this.placeholder);

        this.imageTextures.set(image.file, texture);
        return texture;
    }

    private getLabelTexture(meters: number, pixelRatio: number) {
        const text = `${Number(meters.toFixed(4))} m`;
        const key = `${pixelRatio}:${text}`;
        let label = this.labelTextures.get(key);
        if (label === undefined) {
            const {canvas, widthPx, heightPx} = rasterizeGridlineLabel(text, pixelRatio);
            label = {
                ...this.createTexture(canvas),
                widthPx,
                heightPx,
            };
        } else {
            this.labelTextures.delete(key);
        }

        this.labelTextures.set(key, label);
        return label;
    }

    private createTexture(source: ImageBitmap | HTMLCanvasElement | null): TextureResource {
        const size = {
            width: source?.width ?? 1,
            height: source?.height ?? 1,
        };
        const texture = this.device.createTexture({
            size,
            format: "rgba8unorm",
            usage:
                GPU_TEXTURE_USAGE.textureBinding
                | GPU_TEXTURE_USAGE.copyDst
                | GPU_TEXTURE_USAGE.renderAttachment,
        });

        if (source === null) {
            this.device.queue.writeTexture(
                {texture},
                new Uint8Array(PLACEHOLDER_COLOR.map(channel => Math.round(channel * 255))),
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

        const bindGroup = this.device.createBindGroup({
            layout: this.pipelines.quadPipeline.getBindGroupLayout(1),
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

        return {texture, bindGroup};
    }
}


const buildLineVertices = (frame: CharacterRenderFrame) => {
    const vertices: number[] = [];
    const anchor = frame.editAnchorPx;
    if (anchor !== null) {
        appendRect(
            vertices,
            {x: anchor[0] - 4, y: anchor[1] - 4, width: 8, height: 8},
            CENTER_FILL_COLOR,
        );
    }
    const anchorVertexCount = vertices.length / LINE_VERTEX_FLOAT_COUNT;

    for (const gridline of frame.gridlines) {
        const weightPx = gridline.weight === "origin" ? 4 : 2;
        const color = gridline.weight === "light"
            ? GRIDLINE_LIGHT_COLOR
            : GRIDLINE_STRONG_COLOR;

        if (gridline.orientation === "x") {
            appendRect(
                vertices,
                {
                    x: gridline.offsetPx - weightPx * 0.5,
                    y: 0,
                    width: weightPx,
                    height: frame.heightPx,
                },
                color,
            );
        } else {
            appendRect(
                vertices,
                {
                    x: 0,
                    y: gridline.offsetPx - weightPx * 0.5,
                    width: frame.widthPx,
                    height: weightPx,
                },
                color,
            );
        }
    }

    return {vertices: new Float32Array(vertices), anchorVertexCount};
};

const appendRect = (
    vertices: number[],
    rect: RectPx,
    color: ColorRgba,
) => {
    const p0 = {x: rect.x, y: rect.y};
    const p1 = {x: rect.x, y: rect.y + rect.height};
    const p2 = {x: rect.x + rect.width, y: rect.y};
    const p3 = {x: rect.x + rect.width, y: rect.y + rect.height};

    appendTriangleQuad(
        vertices,
        p0,
        p1,
        p2,
        p3,
        color,
    );
};

const appendTriangleQuad = (
    vertices: number[],
    p0: Point,
    p1: Point,
    p2: Point,
    p3: Point,
    color: ColorRgba,
) => {
    appendLineVertex(vertices, p0, color);
    appendLineVertex(vertices, p1, color);
    appendLineVertex(vertices, p2, color);
    appendLineVertex(vertices, p2, color);
    appendLineVertex(vertices, p1, color);
    appendLineVertex(vertices, p3, color);
};

const appendLineVertex = (
    vertices: number[],
    point: Point,
    color: ColorRgba,
) => {
    vertices.push(
        point.x,
        point.y,
        color[0],
        color[1],
        color[2],
        color[3],
    );
};


const GRIDLINE_LABEL_FONT = "14px Belanosima, sans-serif";
const GRIDLINE_LABEL_COLOR = "rgba(52, 74, 47, 0.68)";

const loadGridlineFont = async () => {
    if (!("fonts" in document)) return;

    try {
        await document.fonts.load(GRIDLINE_LABEL_FONT);
    } catch {
        // Grid labels can use the fallback font.
    }
};

const rasterizeGridlineLabel = (text: string, pixelRatio: number) => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("2d canvas context is unavailable");

    context.font = GRIDLINE_LABEL_FONT;
    const widthPx = Math.max(
        48,
        Math.ceil(context.measureText(text).width) + 16,
    );
    const heightPx = 28;
    canvas.width = Math.ceil(widthPx * pixelRatio);
    canvas.height = Math.ceil(heightPx * pixelRatio);

    context.scale(pixelRatio, pixelRatio);
    context.font = GRIDLINE_LABEL_FONT;
    context.fillStyle = GRIDLINE_LABEL_COLOR;
    context.textBaseline = "top";
    context.fillText(text, 8, 6);
    return {canvas, widthPx, heightPx};
};


type WebGpuPipelines = {
    cameraBindGroupLayout: GPUBindGroupLayout,
    quadPipeline: GPURenderPipeline,
    gridQuadPipeline: GPURenderPipeline,
    gridLinePipeline: GPURenderPipeline,
    linePipeline: GPURenderPipeline,
};

const alphaBlend: GPUBlendState = {
    color: {
        srcFactor: "src-alpha",
        dstFactor: "one-minus-src-alpha",
    },
    alpha: {
        srcFactor: "one",
        dstFactor: "one-minus-src-alpha",
    },
};

const alphaMultiplyBlend: GPUBlendState = {
    color: {
        srcFactor: "dst",
        dstFactor: "one-minus-src-alpha",
    },
    alpha: {
        srcFactor: "one",
        dstFactor: "one-minus-src-alpha",
    },
};

const createQuadPipeline = ({
    device,
    format,
    module,
    bindGroupLayouts,
    fragmentEntryPoint,
    blend,
}: {
    device: GPUDevice,
    format: GPUTextureFormat,
    module: GPUShaderModule,
    bindGroupLayouts: GPUBindGroupLayout[],
    fragmentEntryPoint: string,
    blend: GPUBlendState,
}) => device.createRenderPipeline({
    layout: device.createPipelineLayout({
        bindGroupLayouts,
    }),
    vertex: {
        module,
        entryPoint: "vertex",
    },
    fragment: {
        module,
        entryPoint: fragmentEntryPoint,
        targets: [
            {
                format,
                blend,
            },
        ],
    },
    primitive: {
        topology: "triangle-list",
    },
});

const createLinePipeline = ({
    device,
    format,
    module,
    cameraBindGroupLayout,
    fragmentEntryPoint,
    blend,
}: {
    device: GPUDevice,
    format: GPUTextureFormat,
    module: GPUShaderModule,
    cameraBindGroupLayout: GPUBindGroupLayout,
    fragmentEntryPoint: string,
    blend: GPUBlendState,
}) => device.createRenderPipeline({
    layout: device.createPipelineLayout({
        bindGroupLayouts: [cameraBindGroupLayout],
    }),
    vertex: {
        module,
        entryPoint: "vertex",
        buffers: [
            {
                arrayStride: LINE_VERTEX_BYTE_COUNT,
                attributes: [
                    {
                        shaderLocation: 0,
                        offset: 0,
                        format: "float32x2",
                    },
                    {
                        shaderLocation: 1,
                        offset: 2 * Float32Array.BYTES_PER_ELEMENT,
                        format: "float32x4",
                    },
                ],
            },
        ],
    },
    fragment: {
        module,
        entryPoint: fragmentEntryPoint,
        targets: [
            {
                format,
                blend,
            },
        ],
    },
    primitive: {
        topology: "triangle-list",
    },
});

const createWebGpuPipelines = (
    device: GPUDevice,
    format: GPUTextureFormat,
): WebGpuPipelines => {
    const cameraBindGroupLayout = device.createBindGroupLayout({
        entries: [
            {
                binding: 0,
                visibility: GPU_SHADER_STAGE.vertex,
                buffer: {
                    type: "uniform",
                },
            },
        ],
    });
    const quadBindGroupLayout = device.createBindGroupLayout({
        entries: [
            {
                binding: 0,
                visibility: GPU_SHADER_STAGE.vertex,
                buffer: {
                    type: "uniform",
                },
            },
        ],
    });
    const textureBindGroupLayout = device.createBindGroupLayout({
        entries: [
            {
                binding: 0,
                visibility: GPU_SHADER_STAGE.fragment,
                sampler: {
                    type: "filtering",
                },
            },
            {
                binding: 1,
                visibility: GPU_SHADER_STAGE.fragment,
                texture: {
                    sampleType: "float",
                },
            },
        ],
    });
    const quadModule = device.createShaderModule({
        code: quadShaderCode,
    });
    const lineModule = device.createShaderModule({
        code: lineShaderCode,
    });
    const quadBindGroupLayouts = [
        quadBindGroupLayout,
        textureBindGroupLayout,
        cameraBindGroupLayout,
    ];

    return {
        cameraBindGroupLayout,
        quadPipeline: createQuadPipeline({
            device,
            format,
            module: quadModule,
            bindGroupLayouts: quadBindGroupLayouts,
            fragmentEntryPoint: "fragment",
            blend: alphaBlend,
        }),
        gridQuadPipeline: createQuadPipeline({
            device,
            format,
            module: quadModule,
            bindGroupLayouts: quadBindGroupLayouts,
            fragmentEntryPoint: "multiplyFragment",
            blend: alphaMultiplyBlend,
        }),
        gridLinePipeline: createLinePipeline({
            device,
            format,
            module: lineModule,
            cameraBindGroupLayout,
            fragmentEntryPoint: "multiplyFragment",
            blend: alphaMultiplyBlend,
        }),
        linePipeline: createLinePipeline({
            device,
            format,
            module: lineModule,
            cameraBindGroupLayout,
            fragmentEntryPoint: "fragment",
            blend: alphaBlend,
        }),
    };
};

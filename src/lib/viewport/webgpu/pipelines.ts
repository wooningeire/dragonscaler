import {
    GPU_SHADER_STAGE,
    LINE_VERTEX_BYTE_COUNT,
} from "./constants";
import lineShaderCode from "./shaders/line.wgsl?raw";
import quadShaderCode from "./shaders/quad.wgsl?raw";

export type WebGpuPipelines = {
    cameraBindGroupLayout: GPUBindGroupLayout,
    quadPipeline: GPURenderPipeline,
    gridQuadPipeline: GPURenderPipeline,
    outlineQuadPipeline: GPURenderPipeline,
    dropShadowQuadPipeline: GPURenderPipeline,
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

const additiveBlend: GPUBlendState = {
    color: {
        srcFactor: "src-alpha",
        dstFactor: "one",
    },
    alpha: {
        srcFactor: "one",
        dstFactor: "one-minus-src-alpha",
    },
};

const multiplicativeBlend: GPUBlendState = {
    color: {
        srcFactor: "dst",
        dstFactor: "zero",
    },
    alpha: {
        srcFactor: "zero",
        dstFactor: "one",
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

export const createWebGpuPipelines = (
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
                visibility:
                    GPU_SHADER_STAGE.vertex
                    | GPU_SHADER_STAGE.fragment,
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
        outlineQuadPipeline: createQuadPipeline({
            device,
            format,
            module: quadModule,
            bindGroupLayouts: quadBindGroupLayouts,
            fragmentEntryPoint: "outlineFragment",
            blend: additiveBlend,
        }),
        dropShadowQuadPipeline: createQuadPipeline({
            device,
            format,
            module: quadModule,
            bindGroupLayouts: quadBindGroupLayouts,
            fragmentEntryPoint: "dropShadowFragment",
            blend: multiplicativeBlend,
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

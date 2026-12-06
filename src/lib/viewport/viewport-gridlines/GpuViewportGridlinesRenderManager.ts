import gridlinesShader from "./viewport_gridlines.wgsl?raw";

const N_LINES_IN_DIRECTION_HALF = 75;
const VERTEX_COUNT = (2 * N_LINES_IN_DIRECTION_HALF + 1) * 2 * 2;

export class GpuViewportOverlaysRenderManager {
    private readonly pipeline: GPURenderPipeline;

    constructor({
        device,
        format,
        uniformsBindGroupLayout,
    }: {
        device: GPUDevice,
        format: GPUTextureFormat,
        uniformsBindGroupLayout: GPUBindGroupLayout,
    }) {
        const module = device.createShaderModule({code: gridlinesShader});

        this.pipeline = device.createRenderPipeline({
            label: "viewport gridlines pipeline",
            layout: device.createPipelineLayout({
                bindGroupLayouts: [uniformsBindGroupLayout],
            }),
            vertex: {
                module,
                entryPoint: "vert",
                constants: {
                    n_lines_in_direction_half: N_LINES_IN_DIRECTION_HALF,
                },
            },
            fragment: {
                module,
                entryPoint: "frag",
                targets: [
                    {
                        format,
                        blend: {
                            color: {srcFactor: "one-minus-dst-alpha", dstFactor: "one"},
                            alpha: {srcFactor: "one-minus-dst-alpha", dstFactor: "one"},
                        },
                    },
                ],
            },
            primitive: {topology: "line-list"},
            depthStencil: {
                format: "depth32float",
                depthCompare: "always",
                depthWriteEnabled: false,
            },
        });
    }

    draw({
        renderPassEncoder,
        uniformsBindGroup,
    }: {
        renderPassEncoder: GPURenderPassEncoder,
        uniformsBindGroup: GPUBindGroup,
    }) {
        renderPassEncoder.setPipeline(this.pipeline);
        renderPassEncoder.setBindGroup(0, uniformsBindGroup);
        renderPassEncoder.draw(VERTEX_COUNT);
    }
}

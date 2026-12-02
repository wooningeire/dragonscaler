import renderCharacterDiffuseModuleSrc from "./render_character_diffuse.wgsl?raw";

export class GpuCharacterRenderManager {
    private readonly viewportTextureView: GPUTextureView;
    private readonly viewportDepthTextureView: GPUTextureView;
    // private readonly characterDiffuseTextureView: GPUTextureView;
    private readonly pipeline: GPURenderPipeline;

    private readonly vertBuffer: GPUBuffer;

    constructor({
        device,
        format,
        viewportTextureView,
        viewportDepthTextureView,
        // characterGeometryBindGroupLayout,
        // characterTextureBindGroupLayout,
        // cameraBindGroupLayout,
    }: {
        canvas: HTMLCanvasElement,
        context: GPUCanvasContext,
        device: GPUDevice,
        format: GPUTextureFormat,
        viewportTextureView: GPUTextureView,
        viewportDepthTextureView: GPUTextureView,
        canvasWidthPx: number,
        canvasHeightPx: number,
        // characterGeometryBindGroupLayout: GPUBindGroupLayout,
        // characterTextureBindGroupLayout: GPUBindGroupLayout,
        // cameraBindGroupLayout: GPUBindGroupLayout,
    }) {
        this.viewportTextureView = viewportTextureView;
        this.viewportDepthTextureView = viewportDepthTextureView;

        // const diffuseTexture = device.createTexture({
        //     label: "character diffuse texture",
        //     format: "rgba8unorm",
        //     dimension: "2d",
        //     size: [canvasWidthPx, canvasHeightPx],
        //     usage: GPUTextureUsage.STORAGE_BINDING,
        // });

        // const diffuseTextureBindGroupLayout = device.createBindGroupLayout({
        //     label: "character diffuse texture bind group layout",
        //     entries: [
        //         {
        //             binding: 0,
        //             visibility: GPUShaderStage.FRAGMENT,
        //             buffer: {
        //                 type: "storage",
        //             },
        //         },
        //     ],
        // });

        // const diffuseTextureBindGroup = device.createBindGroup({
        //     label: "character diffuse texture bind group",
        //     layout: diffuseTextureBindGroupLayout,
        //     entries: [
        //         {
        //             binding: 0,
        //             resource: diffuseTexture,
        //         },
        //     ],
        // });

        
        const module = device.createShaderModule({
            label: "render character diffuse module",
            code: renderCharacterDiffuseModuleSrc,
        });


        const pipelineLayout = device.createPipelineLayout({
            label: "render character diffuse pipeline layout",
            bindGroupLayouts: [
                // characterGeometryBindGroupLayout,
                // characterTextureBindGroupLayout,
                // cameraBindGroupLayout,
                // diffuseTextureBindGroupLayout,
            ],
        });

        const pipeline = device.createRenderPipeline({
            label: "render character diffuse pipeline",
            layout: pipelineLayout,
            vertex: {
                module,
                entryPoint: "vert",
                buffers: [
                    {
                        attributes: [
                            {
                                shaderLocation: 0,
                                offset: 0,
                                format: "float32x2",
                            },
                        ],
                        arrayStride: 8,
                        stepMode: "vertex",
                    },
                ],
            },

            fragment: {
                module,
                entryPoint: "frag",
                targets: [
                    {
                        format,
                    },
                ],
            },

            primitive: {
                topology: "triangle-list",
            },

            depthStencil: {
                depthWriteEnabled: true,
                depthCompare: "less",
                format: "depth32float",
            },
        });
        this.pipeline = pipeline;


        const verts = new Float32Array([
            -1, -1,
            3, -1,
            -1, 3,
        ]);
        const vertBuffer = device.createBuffer({
            size: verts.byteLength,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.VERTEX,
        });
        device.queue.writeBuffer(vertBuffer, 0, verts);
        this.vertBuffer = vertBuffer;
    }

    draw({
        commandEncoder,
    }: {
        commandEncoder: GPUCommandEncoder,
    }) {
        const renderPassEncoder = commandEncoder.beginRenderPass({
            label: "character diffuse render pass",

            colorAttachments: [
                {
                    clearValue: {r: 0, g: 0, b: 0, a: 0},
                    loadOp: "clear",
                    storeOp: "store",
                    view: this.viewportTextureView,
                },
            ],

            depthStencilAttachment: {
                depthClearValue: 1,
                depthLoadOp: "clear",
                depthStoreOp: "store",
                view: this.viewportDepthTextureView,
            },
        });

        renderPassEncoder.setVertexBuffer(0, this.vertBuffer);
        renderPassEncoder.setPipeline(this.pipeline);
        renderPassEncoder.draw(3);
        renderPassEncoder.end();
    }
}
import type { Camera } from "../Camera.svelte";
import renderCharacterDiffuseModuleSrc from "./render_character_diffuse.wgsl?raw";

export class GpuCharacterRenderManager {
    private readonly device: GPUDevice;
    private readonly context: GPUCanvasContext;

    // private readonly characterDiffuseTextureView: GPUTextureView;
    private readonly pipeline: GPURenderPipeline;

    private readonly vertBuffer: GPUBuffer;
    private readonly uniformsBuffer: GPUBuffer;
    private readonly uniformsBindGroup: GPUBindGroup;

    constructor({
        context,
        device,
        format,
        // characterGeometryBindGroupLayout,
        // characterTextureBindGroupLayout,
        // cameraBindGroupLayout,
    }: {
        context: GPUCanvasContext,
        device: GPUDevice,
        format: GPUTextureFormat,
        // characterGeometryBindGroupLayout: GPUBindGroupLayout,
        // characterTextureBindGroupLayout: GPUBindGroupLayout,
        // cameraBindGroupLayout: GPUBindGroupLayout,
    }) {
        this.device = device;
        this.context = context;

        // const diffuseTexture = device.createTexture({
        //     label: "character diffuse texture",
        //     format: "rgba8unorm",
        //     dimension: "2d",
        //     size: [canvasWidthPx, canvasHeightPx],
        //     usage: GPUTextureUsage.STORAGE_BINDING,
        // });

        const uniformsBindGroupLayout = device.createBindGroupLayout({
            label: "uniforms bind group layout",
            entries: [
                {
                    binding: 0,
                    visibility: GPUShaderStage.VERTEX,
                    buffer: {
                        type: "uniform",
                    },
                },
            ],
        });

        const uniformsBuffer = device.createBuffer({
            label: "uniforms buffer",
            size: 64,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM,
        });
        this.uniformsBuffer = uniformsBuffer;

        const uniformsBindGroup = device.createBindGroup({
            label: "uniforms bind group",
            layout: uniformsBindGroupLayout,
            entries: [
                {
                    binding: 0,
                    resource: uniformsBuffer,
                },
            ],
        });
        this.uniformsBindGroup = uniformsBindGroup;

        
        const module = device.createShaderModule({
            label: "render character diffuse module",
            code: renderCharacterDiffuseModuleSrc,
        });


        const pipelineLayout = device.createPipelineLayout({
            label: "render character diffuse pipeline layout",
            bindGroupLayouts: [
                uniformsBindGroupLayout,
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
            -0.5, -0.5,
            0, 1,
            0.5, -0.5,
        ]);
        const vertBuffer = device.createBuffer({
            size: verts.byteLength,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.VERTEX,
        });
        device.queue.writeBuffer(vertBuffer, 0, verts);
        this.vertBuffer = vertBuffer;
    }

    draw({
        camera,
        commandEncoder,
        viewportDepthTextureView,
    }: {
        camera: Camera,
        commandEncoder: GPUCommandEncoder,
        viewportDepthTextureView: GPUTextureView,
    }) {
        this.device.queue.writeBuffer(this.uniformsBuffer, 0, camera.viewProjMat);

        const renderPassEncoder = commandEncoder.beginRenderPass({
            label: "character diffuse render pass",

            colorAttachments: [
                {
                    clearValue: {r: 0, g: 0, b: 0, a: 0},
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

        renderPassEncoder.setVertexBuffer(0, this.vertBuffer);
        renderPassEncoder.setBindGroup(0, this.uniformsBindGroup);
        renderPassEncoder.setPipeline(this.pipeline);
        renderPassEncoder.draw(3);

        renderPassEncoder.end();
    }

    destroy() {
        this.vertBuffer.destroy();
        this.uniformsBuffer.destroy();
    }
}
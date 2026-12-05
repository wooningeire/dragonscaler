import { mat4 } from "wgpu-matrix";
import type { Dimensions } from "../../character/CharacterImage.svelte";
import type { Point } from "../../character/measurement/Point";
import type { Camera } from "../Camera.svelte";
import renderCharacterDiffuseModuleSrc from "./render_character_diffuse.wgsl?raw";

export class GpuCharacterRenderManager {
    private readonly device: GPUDevice;
    private readonly context: GPUCanvasContext;

    private readonly pipeline: GPURenderPipeline;

    private readonly vertBuffer: GPUBuffer;
    private readonly uniformsBuffer: GPUBuffer;
    private readonly uniformsBindGroup: GPUBindGroup;

    constructor({
        context,
        device,
        format,
        textureBindGroupLayout,
    }: {
        context: GPUCanvasContext,
        device: GPUDevice,
        format: GPUTextureFormat,
        textureBindGroupLayout: GPUBindGroupLayout,
    }) {
        this.device = device;
        this.context = context;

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
            size: 128,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM,
        });
        this.uniformsBuffer = uniformsBuffer;

        const uniformsBindGroup = device.createBindGroup({
            label: "uniforms bind group",
            layout: uniformsBindGroupLayout,
            entries: [
                {
                    binding: 0,
                    resource: {buffer: uniformsBuffer},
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
                textureBindGroupLayout,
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
                            {
                                shaderLocation: 1,
                                offset: 8,
                                format: "float32x2",
                            },
                        ],
                        arrayStride: 16,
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


        this.vertBuffer = device.createBuffer({
            size: 6 * 16,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.VERTEX,
        });
    }

    draw({
        viewProjMat,
        quad,
        commandEncoder,
        viewportDepthTextureView,
    }: {
        viewProjMat: Camera["viewProjMat"],
        quad: {
            rect: Point & Dimensions,
            textureBindGroup: GPUBindGroup,
            flipX: boolean,
        } | null,
        commandEncoder: GPUCommandEncoder,
        viewportDepthTextureView: GPUTextureView,
    }) {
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

        if (quad !== null) {
            const {x, y, width, height} = quad.rect;
            const modelMat = mat4.translation([x, y, 0]);
            mat4.scale(modelMat, [width, -height, 1], modelMat);

            const uLeft = quad.flipX ? 1 : 0;
            const uRight = 1 - uLeft;
            const verts = new Float32Array([
                0, 0, uLeft, 0,
                1, 0, uRight, 0,
                0, 1, uLeft, 1,
                0, 1, uLeft, 1,
                1, 0, uRight, 0,
                1, 1, uRight, 1,
            ]);
            this.device.queue.writeBuffer(this.vertBuffer, 0, verts);
            this.device.queue.writeBuffer(this.uniformsBuffer, 0, viewProjMat);
            this.device.queue.writeBuffer(this.uniformsBuffer, 64, modelMat);

            renderPassEncoder.setPipeline(this.pipeline);
            renderPassEncoder.setVertexBuffer(0, this.vertBuffer);
            renderPassEncoder.setBindGroup(0, this.uniformsBindGroup);
            renderPassEncoder.setBindGroup(1, quad.textureBindGroup);
            renderPassEncoder.draw(6);
        }

        renderPassEncoder.end();
    }

    destroy() {
        this.vertBuffer.destroy();
        this.uniformsBuffer.destroy();
    }
}

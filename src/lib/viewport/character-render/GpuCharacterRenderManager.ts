import { mat4 } from "wgpu-matrix";
import type { Dimensions } from "../../character/CharacterImage.svelte";
import type { Point } from "../../character/measurement/Point";
import type { Camera } from "../Camera.svelte";
import renderCharacterDiffuseModuleSrc from "./render_character_diffuse.wgsl?raw";
import type { GpuCharacterBindings } from "../character-textures/GpuCharacterTexturesManager";

export class GpuCharacterRenderManager {
    private readonly device: GPUDevice;

    readonly pipeline: GPURenderPipeline;
    readonly vertBuffer: GPUBuffer;

    constructor({
        device,
        format,
        textureBindGroupLayout,
        uniformsBindGroupLayout,
    }: {
        device: GPUDevice,
        format: GPUTextureFormat,
        textureBindGroupLayout: GPUBindGroupLayout,
        uniformsBindGroupLayout: GPUBindGroupLayout,
    }) {
        this.device = device;
        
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
                        // so that quads fill the remaining opacity when rendering front-to-back
                        blend: {
                            color: {
                                operation: "add",
                                srcFactor: "one-minus-dst-alpha",
                                dstFactor: "one",
                            },
                            alpha: {
                                operation: "add",
                                srcFactor: "one-minus-dst-alpha",
                                dstFactor: "one",
                            },
                        },
                    },
                ],
            },

            primitive: {
                topology: "triangle-list",
            },

            depthStencil: {
                depthWriteEnabled: true,
                depthCompare: "less-equal",
                format: "depth32float",
            },
        });
        this.pipeline = pipeline;


        this.vertBuffer = device.createBuffer({
            size: 6 * 8,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.VERTEX,
        });
        this.device.queue.writeBuffer(this.vertBuffer, 0, new Float32Array([
            0, 0,
            1, 0,
            0, 1,
            0, 1,
            1, 0,
            1, 1,
        ]));
    }

    draw({
        renderPassEncoder,
        quad,
    }: {
        renderPassEncoder: GPURenderPassEncoder,
        quad: {
            rect: Point & Dimensions,
            textureBindGroup: GpuCharacterBindings,
            flipX: boolean,
        },
    }) {
        renderPassEncoder.setBindGroup(1, quad.textureBindGroup.bindGroup);
        renderPassEncoder.draw(6);
    }

    destroy() {
        this.vertBuffer.destroy();
    }
}

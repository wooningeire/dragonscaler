import type { Rect } from "../characterRenderModel";
import {
    GPU_BUFFER_USAGE,
    QUAD_UNIFORM_BYTE_COUNT,
    QUAD_UNIFORM_FLOAT_COUNT,
    QUAD_VERTEX_COUNT,
} from "./constants";
import type {
    ColorRgba,
    QuadDrawOptions,
    QuadUniformResource,
    TextureResource,
} from "./types";

export class GpuQuadPipelineManager {
    private readonly uniforms: QuadUniformResource[] = [];

    constructor(
        private readonly device: GPUDevice,
        private readonly pipeline: GPURenderPipeline,
        private readonly cameraBindGroup: GPUBindGroup,
    ) {}

    destroy() {
        for (const uniform of this.uniforms) {
            uniform.buffer.destroy();
        }
    }

    drawTextureQuad(
        pass: GPURenderPassEncoder,
        quadIndex: number,
        rect: Rect,
        texture: TextureResource,
        tint: ColorRgba,
        options: QuadDrawOptions = {},
    ) {
        const uniform = this.writeQuadUniform(
            quadIndex,
            rect,
            tint,
            options,
        );

        pass.setPipeline(this.pipeline);
        pass.setBindGroup(0, uniform.bindGroup);
        pass.setBindGroup(1, texture.bindGroup);
        pass.setBindGroup(2, this.cameraBindGroup);
        pass.draw(QUAD_VERTEX_COUNT);
    }

    private writeQuadUniform(
        index: number,
        rect: Rect,
        tint: ColorRgba,
        options: QuadDrawOptions,
    ) {
        const uniform = this.getQuadUniform(index);
        const data = new Float32Array(QUAD_UNIFORM_FLOAT_COUNT);
        data[0] = options.worldSpace ? 1 : 0;
        data[1] = options.flipX ? 1 : 0;
        data[4] = rect.x;
        data[5] = rect.y;
        data[6] = rect.width;
        data[7] = rect.height;
        data[8] = tint[0];
        data[9] = tint[1];
        data[10] = tint[2];
        data[11] = tint[3];

        this.device.queue.writeBuffer(
            uniform.buffer,
            0,
            data,
        );

        return uniform;
    }

    private getQuadUniform(index: number) {
        while (this.uniforms.length <= index) {
            const buffer = this.device.createBuffer({
                size: QUAD_UNIFORM_BYTE_COUNT,
                usage:
                    GPU_BUFFER_USAGE.uniform
                    | GPU_BUFFER_USAGE.copyDst,
            });
            const bindGroup = this.device.createBindGroup({
                layout: this.pipeline.getBindGroupLayout(0),
                entries: [
                    {
                        binding: 0,
                        resource: {
                            buffer,
                        },
                    },
                ],
            });

            this.uniforms.push({
                buffer,
                bindGroup,
            });
        }

        return this.uniforms[index];
    }
}

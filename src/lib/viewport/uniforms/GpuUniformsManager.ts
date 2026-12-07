import type { Camera } from "../Camera.svelte";

export class GpuUniformsManager {
    private readonly device: GPUDevice;

    readonly uniformsBindGroupLayout: GPUBindGroupLayout;
    readonly uniformsBindGroup: GPUBindGroup;
    readonly uniformsBuffer: GPUBuffer;

    constructor({
        device,
    }: {
        device: GPUDevice
    }) {
        this.device = device;

        const uniformsBindGroupLayout = device.createBindGroupLayout({
            label: "uniforms bind group layout",
            entries: [
                {
                    binding: 0,
                    visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
                    buffer: {
                        type: "uniform",
                    },
                },
            ],
        });
        this.uniformsBindGroupLayout = uniformsBindGroupLayout;

        const uniformsBuffer = device.createBuffer({
            label: "uniforms buffer",
            size: 64 + 4 + 4 + 8,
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
    }

    writeViewport({
        camera,
        accentSilhouetteFac,
    }: {
        camera: Camera,
        accentSilhouetteFac: number,
    }) {
        this.device.queue.writeBuffer(this.uniformsBuffer, 0, camera.viewProjMat);

        const viewInvMat = camera.viewInvMat;
        this.device.queue.writeBuffer(this.uniformsBuffer, 64, new Float32Array([
            camera.heightM,
            accentSilhouetteFac,
            viewInvMat[12],
            viewInvMat[13],
        ]));
    }

    destroy() {
        this.uniformsBuffer.destroy();
    }
}

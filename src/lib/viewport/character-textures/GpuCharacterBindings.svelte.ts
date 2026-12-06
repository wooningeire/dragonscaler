
export class GpuCharacterBindings {
    private readonly device: GPUDevice;
    private readonly sampler: GPUSampler;
    private readonly bindGroupLayout: GPUBindGroupLayout;

    texture: GPUTexture;
    readonly characterUniformsBuffer: GPUBuffer;

    bindGroup: GPUBindGroup = $state()!;

    constructor({
        device,
        texture,
        uniformsBuffer,
        sampler,
        bindGroupLayout,
    }: {
        device: GPUDevice,
        texture: GPUTexture,
        uniformsBuffer: GPUBuffer,
        sampler: GPUSampler,
        bindGroupLayout: GPUBindGroupLayout,
    }) {
        this.device = device;
        this.texture = texture;
        this.sampler = sampler;
        this.bindGroupLayout = bindGroupLayout;
        this.characterUniformsBuffer = uniformsBuffer;

        this.bindGroup = device.createBindGroup({
            layout: bindGroupLayout,
            entries: [
                {
                    binding: 0,
                    resource: sampler,
                },
                {
                    binding: 1,
                    resource: texture.createView(),
                },
                {
                    binding: 2,
                    resource: uniformsBuffer,
                },
            ],
        });
    }

    async setTextureToFile(file: File) {
        const bitmap = await createImageBitmap(file);

        const size = {
            width: bitmap.width,
            height: bitmap.height,
        };
        const texture = this.device.createTexture({
            size,
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        });

        this.device.queue.copyExternalImageToTexture(
            {source: bitmap},
            {texture, premultipliedAlpha: true},
            size,
        );

        try {
            this.texture = texture;

            this.bindGroup = this.device.createBindGroup({
                layout: this.bindGroupLayout,
                entries: [
                    {
                        binding: 0,
                        resource: this.sampler,
                    },
                    {
                        binding: 1,
                        resource: texture.createView(),
                    },
                    {
                        binding: 2,
                        resource: this.characterUniformsBuffer,
                    },
                ],
            });
        } finally {
            bitmap.close();
        }
    }
}
import type { CharacterImage } from "#lib/character/CharacterImage.svelte";

export class GpuCharacterTexturesManager {
    private readonly device: GPUDevice;

    private readonly placeholder: GPUBindGroup;
    private readonly sampler: GPUSampler;
    readonly textureBindGroupLayout: GPUBindGroupLayout;

    private readonly imageTextures = new WeakMap<File, Promise<GPUBindGroup>>();


    constructor({
        device,
    }: {
        device: GPUDevice,
    }) {
        this.device = device;

        this.sampler = device.createSampler({
            magFilter: "nearest",
            minFilter: "nearest",
        });
        
        this.textureBindGroupLayout = device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: GPUShaderStage.FRAGMENT,
                    sampler: {type: "filtering"},
                },
                {
                    binding: 1,
                    visibility: GPUShaderStage.FRAGMENT,
                    texture: {sampleType: "float"},
                },
            ],
        });
        
        this.placeholder = this.createTextureBindGroup(null);
    }


    getCharacterTextureBindGroup(image: CharacterImage | null) {
        if (image === null) return this.placeholder;

        const cachedBindGroup = this.imageTextures.get(image.file);
        if (cachedBindGroup !== undefined) return cachedBindGroup;

        const bindGroup = createImageBitmap(image.file)
            .then(bitmap => {
                try {
                    return this.createTextureBindGroup(bitmap);
                } finally {
                    bitmap.close();
                }
            })
            .catch(() => this.placeholder);

        this.imageTextures.set(image.file, bindGroup);
        return bindGroup;
    }

    private createTextureBindGroup(source: ImageBitmap | null) {
        const size = {
            width: source?.width ?? 1,
            height: source?.height ?? 1,
        };
        const texture = this.device.createTexture({
            size,
            format: "rgba8unorm",
            usage:
                GPUTextureUsage.TEXTURE_BINDING
                | GPUTextureUsage.COPY_DST
                | GPUTextureUsage.RENDER_ATTACHMENT,
        });

        if (source === null) {
            this.device.queue.writeTexture(
                {texture},
                new Uint8Array([230, 230, 230, 255]),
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

        return this.device.createBindGroup({
            layout: this.textureBindGroupLayout,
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
    }
}
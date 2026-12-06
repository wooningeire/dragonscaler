import type { Character } from "#lib/character/Character.svelte.ts";
import type { CharacterImage } from "#lib/character/CharacterImage.svelte";

export class GpuCharacterBindings {
    private readonly device: GPUDevice;
    private readonly sampler: GPUSampler;
    private readonly bindGroupLayout: GPUBindGroupLayout;

    texture: GPUTexture;
    readonly uniformsBuffer: GPUBuffer;

    bindGroup: GPUBindGroup;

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
        this.uniformsBuffer = uniformsBuffer;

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
                        resource: this.uniformsBuffer,
                    },
                ],
            });
        } finally {
            bitmap.close();
        }
    }
}

export class GpuCharacterTexturesManager {
    private readonly device: GPUDevice;

    private readonly placeholderTexture: GPUTexture;
    private readonly sampler: GPUSampler;
    readonly textureBindGroupLayout: GPUBindGroupLayout;

    private readonly characterBindings = new WeakMap<Character, {
        bindings: GpuCharacterBindings,
        isLoadingFile: boolean,
    }>();


    constructor({
        device,
    }: {
        device: GPUDevice,
    }) {
        this.device = device;

        this.sampler = device.createSampler({
            magFilter: "nearest",
            minFilter: "linear",
        });
        
        this.textureBindGroupLayout = device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: GPUShaderStage.FRAGMENT,
                    sampler: {
                        type: "filtering",
                    },
                },
                {
                    binding: 1,
                    visibility: GPUShaderStage.FRAGMENT,
                    texture: {
                        sampleType: "float",
                    },
                },
                {
                    binding: 2,
                    visibility: GPUShaderStage.VERTEX,
                    buffer: {
                        type: "uniform",
                    },
                },
            ],
        });
        
        const placeholderTexture = this.device.createTexture({
            size: [1, 1],
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        });
        device.queue.writeTexture(
            {texture: placeholderTexture},
            new Uint8Array([230, 230, 230, 255]),
            {bytesPerRow: 4},
            [1, 1],
        );
        this.placeholderTexture = placeholderTexture;
    }


    getOrCreateCharacterTextureBindings(character: Character) {
        const existingBindings = this.characterBindings.get(character);
        if (existingBindings !== undefined) {
            if (!existingBindings.isLoadingFile && character.image !== null) {
                existingBindings.bindings.setTextureToFile(character.image.file);
                existingBindings.isLoadingFile = true;
            }
            
            return existingBindings.bindings;
        }



        const uniformsBuffer = this.device.createBuffer({
            label: "character uniforms buffer",
            size: 64,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM,
        });

        const bindings = new GpuCharacterBindings({
            device: this.device,
            texture: this.placeholderTexture,
            uniformsBuffer,
            sampler: this.sampler,
            bindGroupLayout: this.textureBindGroupLayout,
        });
        

        let isLoadingFile = false;
        if (character.image !== null) {
            isLoadingFile = true;

            bindings.setTextureToFile(character.image.file);
        }

        this.characterBindings.set(character, {
            bindings,
            isLoadingFile,
        });
        return bindings;
    }


    destroy() {
        this.placeholderTexture.destroy();
    }
}
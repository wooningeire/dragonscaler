import type { CharacterImage } from "#lib/character/CharacterImage.svelte";
import {
    GPU_TEXTURE_USAGE,
    PLACEHOLDER_COLOR,
} from "./constants";
import type {
    ColorRgba,
    TextTextureSpec,
    TextureResource,
} from "./types";

const TEXT_TEXTURE_CACHE_LIMIT = 256;

export class WebGpuTextureResources {
    private imageTextureCache = new WeakMap<CharacterImage, Promise<TextureResource>>();
    private readonly textTextureCache = new Map<string, TextureResource>();
    private readonly textures = new Set<GPUTexture>();
    private readonly placeholderTexture: TextureResource;
    private destroyed = false;

    constructor(
        private readonly device: GPUDevice,
        private readonly quadPipeline: GPURenderPipeline,
        private readonly sampler: GPUSampler,
        private readonly pixelRatio: number,
    ) {
        this.placeholderTexture = this.createSolidTexture(PLACEHOLDER_COLOR);
    }

    destroy() {
        if (this.destroyed) return;

        this.destroyed = true;
        this.imageTextureCache = new WeakMap();
        this.textTextureCache.clear();

        for (const texture of this.textures) {
            texture.destroy();
        }

        this.textures.clear();
    }

    async getCharacterTextureResource(image: CharacterImage | null) {
        this.assertActive();

        if (image === null) return this.placeholderTexture;

        const cachedTexture = this.imageTextureCache.get(image);
        if (cachedTexture !== undefined) return cachedTexture;

        const texturePromise = this.createImageTextureResource(image).catch(() => {
            if (this.destroyed) {
                throw new Error("WebGPU texture resources have been destroyed");
            }

            return this.placeholderTexture;
        });
        this.imageTextureCache.set(image, texturePromise);
        return texturePromise;
    }

    getTextTexture(spec: TextTextureSpec) {
        this.assertActive();

        const cachedTexture = this.textTextureCache.get(spec.cacheKey);
        if (cachedTexture !== undefined) {
            this.textTextureCache.delete(spec.cacheKey);
            this.textTextureCache.set(spec.cacheKey, cachedTexture);
            return cachedTexture;
        }

        const texture = this.createTextTextureResource(spec);
        this.textTextureCache.set(spec.cacheKey, texture);
        this.evictStaleTextTextures();

        return texture;
    }

    private async createImageTextureResource(image: CharacterImage) {
        this.assertActive();

        const bitmap = await createImageBitmap(image.file);

        try {
            this.assertActive();
            return this.createTextureFromBitmap(bitmap);
        } finally {
            bitmap.close();
        }
    }

    private createTextTextureResource(spec: TextTextureSpec) {
        this.assertActive();

        const canvas = document.createElement("canvas");
        const widthPx = Math.max(1, Math.ceil(spec.widthPx * this.pixelRatio));
        const heightPx = Math.max(1, Math.ceil(spec.heightPx * this.pixelRatio));
        canvas.width = widthPx;
        canvas.height = heightPx;
        const context = canvas.getContext("2d");
        if (context === null) throw new Error("2d canvas context is unavailable");

        context.scale(this.pixelRatio, this.pixelRatio);
        spec.draw(context);

        return this.createTextureFromCanvas(
            canvas,
            spec.widthPx,
            spec.heightPx,
        );
    }

    private createTextureFromBitmap(bitmap: ImageBitmap): TextureResource {
        this.assertActive();

        const texture = this.trackTexture(this.device.createTexture({
            size: {
                width: bitmap.width,
                height: bitmap.height,
            },
            format: "rgba8unorm",
            usage:
                GPU_TEXTURE_USAGE.textureBinding
                | GPU_TEXTURE_USAGE.copyDst
                | GPU_TEXTURE_USAGE.renderAttachment,
        }));

        this.device.queue.copyExternalImageToTexture(
            {
                source: bitmap,
            },
            {
                texture,
            },
            {
                width: bitmap.width,
                height: bitmap.height,
            },
        );

        return {
            texture,
            bindGroup: this.createTextureBindGroup(texture),
            widthPx: bitmap.width / this.pixelRatio,
            heightPx: bitmap.height / this.pixelRatio,
        };
    }

    private createTextureFromCanvas(
        canvas: HTMLCanvasElement,
        widthPx: number,
        heightPx: number,
    ): TextureResource {
        this.assertActive();

        const texture = this.trackTexture(this.device.createTexture({
            size: {
                width: canvas.width,
                height: canvas.height,
            },
            format: "rgba8unorm",
            usage:
                GPU_TEXTURE_USAGE.textureBinding
                | GPU_TEXTURE_USAGE.copyDst
                | GPU_TEXTURE_USAGE.renderAttachment,
        }));

        this.device.queue.copyExternalImageToTexture(
            {
                source: canvas,
            },
            {
                texture,
            },
            {
                width: canvas.width,
                height: canvas.height,
            },
        );

        return {
            texture,
            bindGroup: this.createTextureBindGroup(texture),
            widthPx,
            heightPx,
        };
    }

    private createSolidTexture(color: ColorRgba) {
        const texture = this.trackTexture(this.device.createTexture({
            size: {
                width: 1,
                height: 1,
            },
            format: "rgba8unorm",
            usage:
                GPU_TEXTURE_USAGE.textureBinding
                | GPU_TEXTURE_USAGE.copyDst,
        }));
        this.device.queue.writeTexture(
            {
                texture,
            },
            new Uint8Array(color.map(channel => Math.round(channel * 255))),
            {
                bytesPerRow: 4,
            },
            {
                width: 1,
                height: 1,
            },
        );

        return {
            texture,
            bindGroup: this.createTextureBindGroup(texture),
            widthPx: 1,
            heightPx: 1,
        };
    }

    private evictStaleTextTextures() {
        // Panning and zooming change label cache keys continuously; bounded LRU eviction
        // keeps canvas text textures from growing for the lifetime of the page.
        while (this.textTextureCache.size > TEXT_TEXTURE_CACHE_LIMIT) {
            const staleEntry = this.textTextureCache.entries().next();
            if (staleEntry.done) return;

            const [cacheKey, texture] = staleEntry.value;
            this.textTextureCache.delete(cacheKey);
            this.destroyTextureResource(texture);
        }
    }

    private destroyTextureResource(resource: TextureResource) {
        if (!this.textures.delete(resource.texture)) return;

        resource.texture.destroy();
    }

    private trackTexture(texture: GPUTexture) {
        if (this.destroyed) {
            texture.destroy();
            throw new Error("WebGPU texture resources have been destroyed");
        }

        this.textures.add(texture);
        return texture;
    }

    private assertActive() {
        if (!this.destroyed) return;

        throw new Error("WebGPU texture resources have been destroyed");
    }

    private createTextureBindGroup(texture: GPUTexture) {
        return this.device.createBindGroup({
            layout: this.quadPipeline.getBindGroupLayout(1),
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

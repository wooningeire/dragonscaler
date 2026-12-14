import { defineEnvVars } from "@sveltejs/kit/env";

export const variables = defineEnvVars({
    PUBLIC__POCKETBASE_URL: { public: true, static: true },
    PUBLIC__CHARACTER_IMAGE_CDN_URL: {
        public: true,
        static: true,
        schema: (value) => value?.trim() || "",
    },
});

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(1) @binding(0) var texture_sampler: sampler;
@group(1) @binding(1) var texture_source: texture_2d<f32>;
@group(1) @binding(2) var<uniform> character_uniforms: CharacterUniforms;

struct Uniforms {
    view_proj_mat: mat4x4f,
    camera_height_m: f32,
    accent_silhouette_fac: f32,
}

struct CharacterUniforms {
    model_mat: mat4x4f,
    accent_color: vec3f,
    sorting_altitude: f32,
}

struct VertOut {
    @builtin(position) pos_builtin: vec4f,
    @location(0) pos: vec2f,
    @location(1) screen_uv: vec2f,
    @location(2) texture_uv: vec2f,
}

@vertex
fn vert(
    @location(0) pos: vec2f,
) -> VertOut {
    var out: VertOut;

    let world_pos = character_uniforms.model_mat * vec4f(pos, 0, 1);
    let frustum_pos = uniforms.view_proj_mat * world_pos;

    out.pos_builtin = frustum_pos;
    out.pos = world_pos.xy;
    out.screen_uv = frustum_pos.xy / frustum_pos.w;
    out.texture_uv = pos;

    return out;
}

@fragment
fn frag(
    in: VertOut,
) -> @location(0) vec4f {
    var texture_color = textureSample(texture_source, texture_sampler, in.texture_uv);
    if texture_color.a == 0 { discard; }

    let height_in_frame_frac = uniforms.camera_height_m / character_uniforms.sorting_altitude;
    texture_color.a *= smoothstep(0.05, 0.2, height_in_frame_frac)
        * smoothstep(400, 100, height_in_frame_frac);
    if texture_color.a == 0 { discard; }

    let color = mix(
        texture_color.rgb,
        character_uniforms.accent_color,
        uniforms.accent_silhouette_fac,
    );
    return vec4f(color * texture_color.a, texture_color.a);
}

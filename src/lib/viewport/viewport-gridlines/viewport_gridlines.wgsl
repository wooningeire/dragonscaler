@group(0) @binding(0) var<uniform> uniforms: Uniforms;

override n_lines_in_direction_half: u32;

struct Uniforms {
    view_proj_mat: mat4x4f,
    camera_height_m: f32,
    camera_position_xy: vec2f,
}

struct VertOut {
    @builtin(position) pos_builtin: vec4f,
    @location(0) @interpolate(flat) strength: u32,
}

@vertex
fn vert(
    @builtin(vertex_index) vertex_index: u32,
) -> VertOut {
    let line_index = vertex_index / 2;


    let n_lines_in_direction: u32 = 2 * n_lines_in_direction_half + 1;
    let is_vertical = line_index >= n_lines_in_direction;
    let line_index_in_current_direction = select(
        line_index,
        line_index - n_lines_in_direction,
        is_vertical,
    );


    let spacing: f32 = nearest_power_of_2(uniforms.camera_height_m / 12);
    let line_pos_in_current_direction = (f32(line_index_in_current_direction) - f32(n_lines_in_direction_half)) * spacing;
    let line_pos_in_transverse_direction = select(-1f, 1f, vertex_index % 2 == 0) * f32(n_lines_in_direction_half) * spacing;
    let pos_from_center = select(
        vec2f(line_pos_in_transverse_direction, line_pos_in_current_direction),
        vec2f(line_pos_in_current_direction, line_pos_in_transverse_direction),
        is_vertical,
    );

    
    let closest_gridline_pos_to_camera_center = round(uniforms.camera_position_xy / spacing) * spacing;

    let world_pos = vec4f(closest_gridline_pos_to_camera_center + pos_from_center, 0, 1);

    let line_absolute_index_y = i32(round(world_pos.y / spacing));
    let line_absolute_index_x = i32(round(world_pos.x / spacing));

    return VertOut(
        uniforms.view_proj_mat * world_pos,
        select(
            select(
                0u,
                1u,
                select(line_absolute_index_y, line_absolute_index_x, is_vertical) % 4 == 0,
            ),
            2u,
            line_absolute_index_y == 0,
        ),
    );
}

@fragment
fn frag(
    in: VertOut,
) -> @location(0) vec4f {
    if in.strength <= 1 {
        let alpha = select(0.0625, 0.25, in.strength == 1);
        return vec4f(vec3f(0.2, 0.5, 0.4) * alpha, alpha);
    }

    return vec4(0, 0, 0, 1);
}

fn nearest_power_of_2(value: f32) -> f32 {
    return pow(2, round(log2(value)));
}
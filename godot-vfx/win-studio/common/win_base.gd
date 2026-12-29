extends Node

const FRAME_W := 448
const FRAME_H := 336
const TOTAL_FRAMES := 48
const FPS := 20.0
const CLIMAX_FRAME := 7

var vp: SubViewport
var world_root: Node3D
var cam: Camera3D
var key_light: DirectionalLight3D
var rim_light: DirectionalLight3D
var bounce_light: DirectionalLight3D
var contact_shadow: MeshInstance3D
var contact_shadow_mat: ShaderMaterial

var out_dir: String = ""
var frame_idx: int = 0
var phase: String = "warmup"
var tick_counter: int = 0
var rng := RandomNumberGenerator.new()


func _ready() -> void:
	rng.seed = _get_seed()
	out_dir = _parse_out_dir()
	DirAccess.make_dir_recursive_absolute(out_dir)

	vp = SubViewport.new()
	vp.size = Vector2i(FRAME_W, FRAME_H)
	vp.transparent_bg = true
	vp.own_world_3d = true
	vp.msaa_3d = Viewport.MSAA_4X
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.render_target_clear_mode = SubViewport.CLEAR_MODE_ALWAYS
	add_child(vp)

	_setup_base_studio()
	_build_scene()
	_apply_frame(0)


func _get_seed() -> int:
	return 20261229


func _build_scene() -> void:
	pass


func _apply_frame(_idx: int) -> void:
	pass


func _parse_out_dir() -> String:
	var args := OS.get_cmdline_user_args()
	for i in range(args.size()):
		if args[i] == "--out" and i + 1 < args.size():
			return args[i + 1]
	return ProjectSettings.globalize_path("res://frames")


func _setup_base_studio() -> void:
	world_root = Node3D.new()
	vp.add_child(world_root)

	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_CLEAR_COLOR
	env.background_color = Color(0, 0, 0, 0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.92, 0.94, 1.0)
	env.ambient_light_energy = 0.65
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	env.glow_enabled = false
	we.environment = env
	world_root.add_child(we)

	cam = Camera3D.new()
	cam.fov = 39.0
	cam.near = 0.2
	cam.far = 45.0
	world_root.add_child(cam)
	configure_camera(Vector3(0.0, 2.2, 9.6), Vector3(0.0, 1.0, 0.0), 39.0)
	cam.current = true

	key_light = DirectionalLight3D.new()
	key_light.light_color = Color(1.0, 0.95, 0.86)
	key_light.light_energy = 1.75
	key_light.rotation_degrees = Vector3(-35.0, -32.0, 0.0)
	world_root.add_child(key_light)

	rim_light = DirectionalLight3D.new()
	rim_light.light_color = Color(0.76, 0.90, 1.0)
	rim_light.light_energy = 1.25
	rim_light.rotation_degrees = Vector3(-16.0, 148.0, 0.0)
	world_root.add_child(rim_light)

	bounce_light = DirectionalLight3D.new()
	bounce_light.light_color = Color(0.85, 0.78, 0.62)
	bounce_light.light_energy = 0.40
	bounce_light.rotation_degrees = Vector3(68.0, 0.0, 0.0)
	world_root.add_child(bounce_light)

	contact_shadow_mat = _make_radial_glow_mat(Color(0.01, 0.02, 0.04), 1.9, 0.0, true)
	contact_shadow = _add_plane(world_root, Vector3(0.0, 0.02, 0.0), Vector2(4.2, 3.2), contact_shadow_mat)


func add_glint_light(pos: Vector3, color: Color, energy: float = 2.6, range_m: float = 12.0) -> OmniLight3D:
	var glint := OmniLight3D.new()
	glint.position = pos
	glint.light_color = color
	glint.light_energy = energy
	glint.omni_range = range_m
	world_root.add_child(glint)
	return glint


func configure_camera(pos: Vector3, target: Vector3, fov_deg: float = 39.0) -> void:
	cam.fov = fov_deg
	cam.position = pos
	cam.look_at(target, Vector3.UP)


func set_shadow(pos: Vector3, sx: float, sz: float, opacity: float) -> void:
	contact_shadow.visible = opacity > 0.005
	contact_shadow.position = Vector3(pos.x, 0.02, pos.z)
	contact_shadow.scale = Vector3(maxf(0.05, sx), 1.0, maxf(0.05, sz))
	contact_shadow_mat.set_shader_parameter("opacity", clampf(opacity, 0.0, 1.0))


func _make_mat(
	albedo: Color,
	roughness: float = 0.42,
	metallic: float = 0.0,
	emission: Color = Color(0, 0, 0),
	emission_energy: float = 0.0,
	alpha: float = 1.0,
	unshaded: bool = false
) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(albedo.r, albedo.g, albedo.b, alpha)
	m.roughness = roughness
	m.metallic = metallic
	if unshaded:
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	if emission_energy > 0.0:
		m.emission_enabled = true
		m.emission = emission
		m.emission_energy_multiplier = emission_energy
	if alpha < 0.999:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m


func _make_radial_glow_mat(color: Color, power: float = 2.2, alpha: float = 0.85, radial: bool = true) -> ShaderMaterial:
	var sm := ShaderMaterial.new()
	var sh := Shader.new()
	if radial:
		sh.code = """
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled;
uniform vec4 tint : source_color = vec4(1.0);
uniform float falloff = 2.2;
uniform float opacity = 0.85;
void fragment() {
	float d = clamp(length(UV - vec2(0.5)) * 2.0, 0.0, 1.0);
	float a = pow(1.0 - d, falloff) * opacity;
	ALBEDO = tint.rgb;
	ALPHA = a;
}
"""
	else:
		sh.code = """
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_back;
uniform vec4 tint : source_color = vec4(1.0);
uniform float falloff = 2.6;
uniform float opacity = 0.55;
void fragment() {
	float ndv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float a = pow(ndv, falloff) * opacity;
	ALBEDO = tint.rgb;
	ALPHA = a;
}
"""
	sm.shader = sh
	sm.set_shader_parameter("tint", color)
	sm.set_shader_parameter("falloff", power)
	sm.set_shader_parameter("opacity", alpha)
	return sm


func _add_sphere(parent: Node3D, pos: Vector3, radius: float, mat: Material, scl: Vector3 = Vector3.ONE, segs: int = 24) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = segs
	mesh.rings = maxi(10, segs / 2)
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.scale = scl
	parent.add_child(mi)
	return mi


func _add_capsule(parent: Node3D, pos: Vector3, radius: float, height: float, mat: Material, rot_deg: Vector3 = Vector3.ZERO, segs: int = 20) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := CapsuleMesh.new()
	mesh.radius = radius
	mesh.height = height
	mesh.radial_segments = segs
	mesh.rings = 8
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	parent.add_child(mi)
	return mi


func _add_cyl(parent: Node3D, pos: Vector3, r_top: float, r_bot: float, height: float, mat: Material, rot_deg: Vector3 = Vector3.ZERO, segs: int = 20) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = r_top
	mesh.bottom_radius = r_bot
	mesh.height = height
	mesh.radial_segments = segs
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	parent.add_child(mi)
	return mi


func _add_torus(parent: Node3D, pos: Vector3, inner_r: float, outer_r: float, mat: Material, rot_deg: Vector3 = Vector3.ZERO, rings: int = 32) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := TorusMesh.new()
	mesh.inner_radius = inner_r
	mesh.outer_radius = outer_r
	mesh.rings = rings
	mesh.ring_segments = 16
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	parent.add_child(mi)
	return mi


func _add_box(parent: Node3D, pos: Vector3, size: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	parent.add_child(mi)
	return mi


func _add_prism(parent: Node3D, pos: Vector3, size: Vector3, mat: Material, rot_deg: Vector3 = Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := PrismMesh.new()
	mesh.size = size
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	parent.add_child(mi)
	return mi


func _add_plane(parent: Node3D, pos: Vector3, size: Vector2, mat: Material, rot_deg: Vector3 = Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := PlaneMesh.new()
	mesh.size = size
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.rotation_degrees = rot_deg
	parent.add_child(mi)
	return mi


func _ease_out_cubic(t: float) -> float:
	var x := clampf(t, 0.0, 1.0)
	return 1.0 - pow(1.0 - x, 3.0)


func _ease_in_quad(t: float) -> float:
	var x := clampf(t, 0.0, 1.0)
	return x * x


func _ease_out_back(t: float) -> float:
	var x := clampf(t, 0.0, 1.0)
	var c1 := 1.70158
	var c3 := c1 + 1.0
	return 1.0 + c3 * pow(x - 1.0, 3.0) + c1 * pow(x - 1.0, 2.0)


func _process(_delta: float) -> void:
	tick_counter += 1
	if phase == "warmup":
		if tick_counter >= 4:
			phase = "set_pose"
			tick_counter = 0
		return

	if phase == "set_pose":
		_apply_frame(frame_idx)
		phase = "wait_render"
		tick_counter = 0
		return

	if phase == "wait_render":
		if tick_counter >= 2:
			var img := vp.get_texture().get_image()
			var path := out_dir.path_join("frame_%03d.png" % frame_idx)
			var err := img.save_png(path)
			if err != OK:
				push_error("Failed saving %s (err=%d)" % [path, err])
				get_tree().quit(2)
				return
			frame_idx += 1
			if frame_idx >= TOTAL_FRAMES:
				print("GODOT_RENDER_DONE frames=%d out=%s" % [TOTAL_FRAMES, out_dir])
				get_tree().quit(0)
				return
			phase = "set_pose"
			tick_counter = 0

extends Node

const FRAME_W := 448
const FRAME_H := 336
const TOTAL_FRAMES := 42
const IMPACT_FRAME := 11
const FPS := 30.0

var vp: SubViewport
var world_root: Node3D
var actor_root: Node3D
var reindeer_root: Node3D
var santa_root: Node3D
var hat_root: Node3D
var pom_node: MeshInstance3D
var right_arm_pivot: Node3D
var left_arm_pivot: Node3D
var neck_pivot: Node3D
var tail_pivot: Node3D
var leg_pivots: Array[Node3D] = []
var nose_halo: MeshInstance3D
var nose_light: OmniLight3D
var nose_mat: StandardMaterial3D
var contact_shadow: MeshInstance3D
var contact_shadow_mat: ShaderMaterial

var trail_root: Node3D
var trail_puffs: Array[Dictionary] = []

var impact_root: Node3D
var shockwave_outer: MeshInstance3D
var shockwave_outer_mat: StandardMaterial3D
var shockwave_gold: MeshInstance3D
var shockwave_gold_mat: StandardMaterial3D
var impact_flash_disc: MeshInstance3D
var impact_flash_mat: ShaderMaterial
var gifts: Array[Dictionary] = []
var bells: Array[Dictionary] = []
var canes: Array[Dictionary] = []
var snow_chunks: Array[Dictionary] = []
var stars_root: Node3D
var dizzy_stars: Array[Node3D] = []

var out_dir: String = ""
var frame_idx: int = 0
var phase: String = "warmup"
var tick_counter: int = 0
var rng := RandomNumberGenerator.new()


func _ready() -> void:
	rng.seed = 20261225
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

	_setup_environment_and_camera()
	_build_santa_and_reindeer()
	_build_trail_and_impact_props()

	set_frame_pose(0)


func _parse_out_dir() -> String:
	var args := OS.get_cmdline_user_args()
	for i in range(args.size()):
		if args[i] == "--out" and i + 1 < args.size():
			return args[i + 1]
	return ProjectSettings.globalize_path("res://frames")


func _make_mat(
	albedo: Color,
	roughness: float = 0.42,
	metallic: float = 0.0,
	emission: Color = Color(0, 0, 0),
	emission_energy: float = 0.0,
	alpha: float = 1.0
) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(albedo.r, albedo.g, albedo.b, alpha)
	m.roughness = roughness
	m.metallic = metallic
	if emission_energy > 0.0:
		m.emission_enabled = true
		m.emission = emission
		m.emission_energy_multiplier = emission_energy
	if alpha < 0.999:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m


func _add_sphere(parent: Node3D, pos: Vector3, radius: float, mat: Material, scl: Vector3 = Vector3.ONE, segs: int = 24) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = segs
	mesh.rings = max(12, segs / 2)
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.scale = scl
	parent.add_child(mi)
	return mi


func _add_capsule(parent: Node3D, pos: Vector3, radius: float, height: float, mat: Material, rot_deg: Vector3 = Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := CapsuleMesh.new()
	mesh.radius = radius
	mesh.height = height
	mesh.radial_segments = 20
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


func _add_torus(parent: Node3D, pos: Vector3, inner_r: float, outer_r: float, mat: Material, rot_deg: Vector3 = Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := TorusMesh.new()
	mesh.inner_radius = inner_r
	mesh.outer_radius = outer_r
	mesh.rings = 32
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


func _setup_environment_and_camera() -> void:
	world_root = Node3D.new()
	vp.add_child(world_root)

	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_CLEAR_COLOR
	env.background_color = Color(0, 0, 0, 0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.92, 0.94, 1.0)
	env.ambient_light_energy = 0.62
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	env.glow_enabled = false
	we.environment = env
	world_root.add_child(we)

	var cam := Camera3D.new()
	cam.fov = 39.0
	cam.near = 0.2
	cam.far = 40.0
	cam.position = Vector3(0.0, 3.05, 9.75)
	world_root.add_child(cam)
	cam.look_at(Vector3(0.0, 1.15, 0.0), Vector3.UP)
	cam.current = true

	# Warm upper-left key light (matches toy-figurine studio look)
	var key := DirectionalLight3D.new()
	key.light_color = Color(1.0, 0.95, 0.86)
	key.light_energy = 1.65
	key.rotation_degrees = Vector3(-40.0, -34.0, 0.0)
	world_root.add_child(key)

	# Cool icy-blue rim light from back-right for sharp separation over emerald/navy tables
	var rim := DirectionalLight3D.new()
	rim.light_color = Color(0.76, 0.90, 1.0)
	rim.light_energy = 1.10
	rim.rotation_degrees = Vector3(-18.0, 148.0, 0.0)
	world_root.add_child(rim)

	# Subtle warm green-gold bounce light from mahjong felt below
	var bounce := DirectionalLight3D.new()
	bounce.light_color = Color(0.55, 0.88, 0.72)
	bounce.light_energy = 0.34
	bounce.rotation_degrees = Vector3(68.0, 0.0, 0.0)
	world_root.add_child(bounce)


func _build_santa_and_reindeer() -> void:
	# Soft feathered grounded contact shadow beneath Rudolph on y = 0.02
	contact_shadow_mat = _make_radial_glow_mat(Color(0.01, 0.03, 0.02), 1.85, 0.0, true)
	contact_shadow = MeshInstance3D.new()
	var cs_mesh := PlaneMesh.new()
	cs_mesh.size = Vector2(3.6, 3.0)
	contact_shadow.mesh = cs_mesh
	contact_shadow.material_override = contact_shadow_mat
	contact_shadow.position = Vector3(0.0, 0.02, 0.35)
	world_root.add_child(contact_shadow)

	# Local orientation convention: front = -X, tail = +X, up = +Y
	actor_root = Node3D.new()
	world_root.add_child(actor_root)

	reindeer_root = Node3D.new()
	actor_root.add_child(reindeer_root)

	var fur_brown := _make_mat(Color("9A5328"), 0.36, 0.04)
	var fur_dark := _make_mat(Color("5D3014"), 0.42, 0.03)
	var fur_cream := _make_mat(Color("F7E7CE"), 0.45, 0.0)
	var antler_mat := _make_mat(Color("E4BE82"), 0.38, 0.08)
	var hoof_mat := _make_mat(Color("261B16"), 0.25, 0.15)
	var eye_mat := _make_mat(Color("0E0B10"), 0.08, 0.25)
	var white_gloss := _make_mat(Color("FFFFFF"), 0.12, 0.0, Color("FFFFFF"), 0.35)
	var saddle_red := _make_mat(Color("D81E2B"), 0.28, 0.08)
	var gold_mat := _make_mat(Color("FFD24C"), 0.20, 0.88, Color("E59F1C"), 0.12)
	var leather_mat := _make_mat(Color("2E1C13"), 0.28, 0.12)
	nose_mat = _make_mat(Color("C80414"), 0.10, 0.04, Color("FF0E1D"), 1.35)
	var halo_mat := _make_radial_glow_mat(Color("FF2638"), 3.2, 0.42, false)

	# Torso & fluffy chest
	_add_capsule(reindeer_root, Vector3(0.0, 1.05, 0.0), 0.50, 1.72, fur_brown, Vector3(0, 0, 90))
	_add_sphere(reindeer_root, Vector3(-0.62, 1.02, 0.0), 0.46, fur_cream, Vector3(0.95, 1.02, 0.90))
	_add_sphere(reindeer_root, Vector3(0.68, 1.12, 0.0), 0.47, fur_brown, Vector3(1.0, 0.96, 0.92))

	# Crimson saddle blanket with gold trim
	_add_box(reindeer_root, Vector3(0.08, 1.28, 0.0), Vector3(0.95, 0.48, 0.96), saddle_red)
	_add_box(reindeer_root, Vector3(0.08, 1.04, 0.49), Vector3(0.98, 0.07, 0.04), gold_mat)
	_add_box(reindeer_root, Vector3(0.08, 1.04, -0.49), Vector3(0.98, 0.07, 0.04), gold_mat)
	_add_box(reindeer_root, Vector3(0.57, 1.18, 0.0), Vector3(0.04, 0.34, 0.98), gold_mat)
	_add_box(reindeer_root, Vector3(-0.41, 1.18, 0.0), Vector3(0.04, 0.34, 0.98), gold_mat)
	_add_torus(reindeer_root, Vector3(0.08, 1.08, 0.0), 0.46, 0.54, leather_mat, Vector3(0, 0, 90))

	# Festive collar with 5 jingle bells
	_add_torus(reindeer_root, Vector3(-0.64, 1.32, 0.0), 0.36, 0.46, saddle_red, Vector3(0, 0, 52))
	for i in range(5):
		var ang := -1.1 + float(i) * 0.55
		var bx := -0.82 - cos(ang) * 0.16
		var by: float = 1.18 + absf(ang) * 0.12
		var bz := sin(ang) * 0.42
		_add_sphere(reindeer_root, Vector3(bx, by, bz), 0.085, gold_mat, Vector3.ONE, 14)

	# Tail puff
	tail_pivot = Node3D.new()
	tail_pivot.position = Vector3(1.06, 1.24, 0.0)
	reindeer_root.add_child(tail_pivot)
	_add_sphere(tail_pivot, Vector3(0.14, 0.10, 0.0), 0.19, fur_cream, Vector3(1.15, 0.95, 0.90), 16)

	# Neck & expressive Rudolph head
	neck_pivot = Node3D.new()
	neck_pivot.position = Vector3(-0.68, 1.24, 0.0)
	reindeer_root.add_child(neck_pivot)

	_add_capsule(neck_pivot, Vector3(-0.18, 0.36, 0.0), 0.28, 0.86, fur_brown, Vector3(0, 0, 26))
	_add_sphere(neck_pivot, Vector3(-0.28, 0.24, 0.0), 0.25, fur_cream, Vector3(0.85, 1.15, 0.82), 18)

	var head := Node3D.new()
	head.position = Vector3(-0.42, 0.78, 0.0)
	neck_pivot.add_child(head)

	_add_sphere(head, Vector3(0.0, 0.04, 0.0), 0.36, fur_brown, Vector3(1.15, 0.98, 0.95))
	# Snout
	_add_capsule(head, Vector3(-0.34, -0.05, 0.0), 0.20, 0.48, fur_cream, Vector3(0, 0, 82))
	_add_sphere(head, Vector3(-0.28, 0.03, 0.0), 0.22, fur_brown, Vector3(1.12, 0.78, 0.88), 18)

	# Iconic glowing bright-red nose + halo + OmniLight
	_add_sphere(head, Vector3(-0.56, -0.02, 0.0), 0.165, nose_mat, Vector3(1.06, 0.98, 1.0))
	nose_halo = _add_sphere(head, Vector3(-0.56, -0.02, 0.0), 0.30, halo_mat, Vector3.ONE, 18)
	nose_light = OmniLight3D.new()
	nose_light.position = Vector3(-0.68, -0.02, 0.0)
	nose_light.light_color = Color("FF2233")
	nose_light.light_energy = 2.6
	nose_light.omni_range = 4.2
	head.add_child(nose_light)

	# Big glossy cartoon eyes + catchlights + expressive eyebrows
	for side in [-1.0, 1.0]:
		_add_sphere(head, Vector3(-0.18, 0.16, side * 0.25), 0.095, eye_mat, Vector3(0.9, 1.12, 0.75), 14)
		_add_sphere(head, Vector3(-0.23, 0.20, side * 0.29), 0.032, white_gloss, Vector3.ONE, 10)
		_add_box(head, Vector3(-0.16, 0.29, side * 0.24), Vector3(0.14, 0.04, 0.07), fur_dark, Vector3(side * 16.0, 0.0, -18.0))
		# Ears
		var ear := _add_sphere(head, Vector3(0.20, 0.18, side * 0.30), 0.16, fur_brown, Vector3(1.15, 0.50, 0.65), 14)
		ear.rotation_degrees = Vector3(side * -26.0, side * 12.0, -24.0)
		_add_sphere(head, Vector3(0.18, 0.17, side * 0.33), 0.10, fur_cream, Vector3(0.95, 0.36, 0.45), 12)

	# Sculpted multi-tine branching antlers
	for side in [-1.0, 1.0]:
		var ant := Node3D.new()
		ant.position = Vector3(0.06, 0.32, side * 0.18)
		ant.rotation_degrees = Vector3(side * -24.0, side * 8.0, -12.0)
		head.add_child(ant)
		# Main sweeping beam
		_add_cyl(ant, Vector3(0.06, 0.28, 0.0), 0.042, 0.062, 0.60, antler_mat, Vector3(0, 0, -16), 12)
		_add_cyl(ant, Vector3(0.20, 0.68, side * 0.08), 0.028, 0.045, 0.52, antler_mat, Vector3(side * -14, 0, -34), 12)
		# Front brow tine
		_add_cyl(ant, Vector3(-0.12, 0.34, side * 0.05), 0.020, 0.036, 0.34, antler_mat, Vector3(side * -8, 0, 42), 10)
		# Mid tine
		_add_cyl(ant, Vector3(0.02, 0.64, side * 0.12), 0.018, 0.034, 0.36, antler_mat, Vector3(side * -26, 0, 22), 10)
		# Crown fork
		_add_cyl(ant, Vector3(0.34, 0.88, side * 0.12), 0.016, 0.030, 0.30, antler_mat, Vector3(side * -18, 0, -52), 10)

	# 4 Articulated legs with hooves (FL, FR, BL, BR)
	var leg_defs := [
		Vector3(-0.58, 0.88, 0.30),
		Vector3(-0.58, 0.88, -0.30),
		Vector3(0.56, 0.88, 0.30),
		Vector3(0.56, 0.88, -0.30),
	]
	for p in leg_defs:
		var pivot := Node3D.new()
		pivot.position = p
		reindeer_root.add_child(pivot)
		_add_capsule(pivot, Vector3(0.0, -0.24, 0.0), 0.115, 0.50, fur_brown, Vector3.ZERO)
		_add_capsule(pivot, Vector3(0.02, -0.58, 0.0), 0.088, 0.44, fur_dark, Vector3(0, 0, -4))
		_add_cyl(pivot, Vector3(0.0, -0.82, 0.0), 0.095, 0.125, 0.16, hoof_mat, Vector3.ZERO, 14)
		leg_pivots.append(pivot)

	# Golden reins from saddle toward Rudolph's head
	for side in [-1.0, 1.0]:
		_add_cyl(reindeer_root, Vector3(-0.62, 1.62, side * 0.30), 0.018, 0.018, 0.92, gold_mat, Vector3(side * -4.0, 0.0, 56.0), 8)

	# === SANTA CLAUS ===
	santa_root = Node3D.new()
	santa_root.position = Vector3(0.08, 1.48, 0.0)
	actor_root.add_child(santa_root)

	var santa_red := _make_mat(Color("DC1424"), 0.30, 0.04)
	var trim_white := _make_mat(Color("FBFBFF"), 0.52, 0.0)
	var skin_mat := _make_mat(Color("FFCCA8"), 0.38, 0.0)
	var blush_mat := _make_mat(Color("FF7D8E"), 0.42, 0.0)
	var boot_mat := _make_mat(Color("1E1B20"), 0.22, 0.18)
	var sack_mat := _make_mat(Color("B47438"), 0.55, 0.02)

	# Plump crimson body + fur trim + glossy black belt & gleaming gold buckle
	_add_sphere(santa_root, Vector3(0.0, 0.34, 0.0), 0.46, santa_red, Vector3(1.06, 1.02, 0.98))
	_add_torus(santa_root, Vector3(0.0, 0.04, 0.0), 0.32, 0.45, trim_white, Vector3.ZERO)
	_add_torus(santa_root, Vector3(0.0, 0.26, 0.0), 0.37, 0.46, leather_mat, Vector3.ZERO)
	_add_box(santa_root, Vector3(-0.44, 0.26, 0.0), Vector3(0.08, 0.18, 0.22), gold_mat)
	_add_box(santa_root, Vector3(-0.455, 0.26, 0.0), Vector3(0.07, 0.09, 0.12), leather_mat)
	# Center white fur stripe down coat front
	_add_box(santa_root, Vector3(-0.41, 0.45, 0.0), Vector3(0.09, 0.46, 0.13), trim_white)

	# Santa legs straddling saddle + black boots
	for side in [-1.0, 1.0]:
		_add_capsule(santa_root, Vector3(-0.08, -0.02, side * 0.44), 0.15, 0.48, santa_red, Vector3(side * -22.0, 0, 26.0))
		_add_sphere(santa_root, Vector3(-0.22, -0.22, side * 0.52), 0.13, boot_mat, Vector3(1.35, 0.78, 0.92), 14)
		_add_torus(santa_root, Vector3(-0.18, -0.14, side * 0.50), 0.08, 0.13, trim_white, Vector3(side * -20.0, 0, 18.0))

	# Bulging gift sack behind Santa with wrapped boxes peeking out
	_add_sphere(santa_root, Vector3(0.58, 0.28, 0.0), 0.36, sack_mat, Vector3(0.95, 1.15, 0.98))
	_add_torus(santa_root, Vector3(0.52, 0.58, 0.0), 0.11, 0.18, gold_mat, Vector3(0, 0, -14))
	_add_box(santa_root, Vector3(0.60, 0.74, 0.12), Vector3(0.24, 0.24, 0.24), _make_mat(Color("16A34A"), 0.28, 0.05), Vector3(18, 25, -14))
	_add_box(santa_root, Vector3(0.48, 0.72, -0.14), Vector3(0.22, 0.26, 0.22), _make_mat(Color("2563EB"), 0.28, 0.05), Vector3(-16, -20, 12))

	# Jolly Head
	var shead := Node3D.new()
	shead.position = Vector3(-0.04, 0.92, 0.0)
	santa_root.add_child(shead)
	_add_sphere(shead, Vector3.ZERO, 0.29, skin_mat, Vector3(1.02, 0.98, 0.96))
	# Rosy cheeks & button nose
	_add_sphere(shead, Vector3(-0.27, -0.02, 0.0), 0.075, blush_mat, Vector3(1.05, 0.85, 0.95), 14)
	for side in [-1.0, 1.0]:
		_add_sphere(shead, Vector3(-0.19, -0.06, side * 0.16), 0.068, blush_mat, Vector3(0.85, 0.68, 0.85), 12)
		_add_sphere(shead, Vector3(-0.21, 0.06, side * 0.11), 0.036, eye_mat, Vector3.ONE, 10)
		_add_sphere(shead, Vector3(-0.23, 0.08, side * 0.125), 0.013, white_gloss, Vector3.ONE, 8)
		# Fluffy eyebrows
		_add_sphere(shead, Vector3(-0.21, 0.14, side * 0.11), 0.05, trim_white, Vector3(0.75, 0.50, 1.25), 10)

	# Full layered fluffy 3D beard + bushy mustache
	_add_sphere(shead, Vector3(-0.18, -0.22, 0.0), 0.25, trim_white, Vector3(0.95, 1.12, 1.08), 18)
	_add_sphere(shead, Vector3(-0.24, -0.40, 0.0), 0.19, trim_white, Vector3(0.86, 1.05, 0.95), 16)
	_add_sphere(shead, Vector3(-0.10, -0.18, 0.20), 0.14, trim_white, Vector3.ONE, 12)
	_add_sphere(shead, Vector3(-0.10, -0.18, -0.20), 0.14, trim_white, Vector3.ONE, 12)
	for side in [-1.0, 1.0]:
		_add_sphere(shead, Vector3(-0.28, -0.10, side * 0.095), 0.082, trim_white, Vector3(0.70, 0.58, 1.32), 12)

	# Curved tall red Santa hat with bouncy white pom-pom
	hat_root = Node3D.new()
	hat_root.position = Vector3(0.0, 0.19, 0.0)
	shead.add_child(hat_root)
	_add_torus(hat_root, Vector3(0.0, 0.0, 0.0), 0.22, 0.30, trim_white, Vector3.ZERO)
	_add_cyl(hat_root, Vector3(0.06, 0.18, 0.0), 0.16, 0.26, 0.36, santa_red, Vector3(0, 0, -18), 20)
	_add_cyl(hat_root, Vector3(0.24, 0.35, 0.0), 0.06, 0.15, 0.36, santa_red, Vector3(0, 0, -56), 16)
	pom_node = _add_sphere(hat_root, Vector3(0.42, 0.38, 0.0), 0.105, trim_white, Vector3.ONE, 14)

	# Arms: left holds golden reins, right waves high then whips back on crash!
	left_arm_pivot = Node3D.new()
	left_arm_pivot.position = Vector3(-0.08, 0.54, -0.36)
	santa_root.add_child(left_arm_pivot)
	_add_capsule(left_arm_pivot, Vector3(-0.22, -0.06, -0.06), 0.12, 0.44, santa_red, Vector3(12, 0, 72))
	_add_sphere(left_arm_pivot, Vector3(-0.42, -0.10, -0.08), 0.11, trim_white, Vector3.ONE, 12)
	_add_sphere(left_arm_pivot, Vector3(-0.48, -0.11, -0.08), 0.095, leather_mat, Vector3.ONE, 12)

	right_arm_pivot = Node3D.new()
	right_arm_pivot.position = Vector3(0.02, 0.56, 0.42)
	santa_root.add_child(right_arm_pivot)
	_add_capsule(right_arm_pivot, Vector3(0.14, 0.22, 0.14), 0.115, 0.44, santa_red, Vector3(24, 0, -28))
	_add_sphere(right_arm_pivot, Vector3(0.24, 0.40, 0.22), 0.105, trim_white, Vector3.ONE, 12)
	_add_sphere(right_arm_pivot, Vector3(0.28, 0.46, 0.25), 0.095, leather_mat, Vector3.ONE, 12)


func _build_trail_and_impact_props() -> void:
	# Approach golden stardust trail
	trail_root = Node3D.new()
	world_root.add_child(trail_root)
	var trail_mat_gold := _make_mat(Color("FFE89A"), 0.25, 0.4, Color("FFD152"), 1.5, 0.85)
	var trail_mat_ice := _make_mat(Color("DDF4FF"), 0.3, 0.1, Color("AEE0FF"), 1.1, 0.80)
	for i in range(14):
		var m := trail_mat_gold if i % 2 == 0 else trail_mat_ice
		var puff := _add_sphere(trail_root, Vector3.ZERO, 0.10 + rng.randf() * 0.09, m, Vector3.ONE, 10)
		puff.visible = false
		trail_puffs.append({
			"node": puff,
			"lag": float(i) * 0.06 + 0.04,
			"offset": Vector3(rng.randf_range(0.6, 1.5), rng.randf_range(-0.35, 0.55), rng.randf_range(-0.55, 0.55)),
			"base_scale": rng.randf_range(0.7, 1.35),
		})

	# Impact props root at center table contact (0, 0, 0.35)
	impact_root = Node3D.new()
	impact_root.position = Vector3(0.0, 0.0, 0.35)
	world_root.add_child(impact_root)

	shockwave_outer_mat = _make_mat(Color("EEF9FF"), 0.2, 0.0, Color("C9EEFF"), 1.2, 0.0)
	shockwave_outer_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	shockwave_outer = _add_torus(impact_root, Vector3(0.0, 0.06, 0.0), 0.90, 0.99, shockwave_outer_mat)
	shockwave_outer.visible = false

	shockwave_gold_mat = _make_mat(Color("FFE68A"), 0.15, 0.0, Color("FFC83D"), 1.4, 0.0)
	shockwave_gold_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	shockwave_gold = _add_torus(impact_root, Vector3(0.0, 0.08, 0.0), 0.62, 0.69, shockwave_gold_mat)
	shockwave_gold.visible = false

	impact_flash_mat = _make_radial_glow_mat(Color("FFF5C8"), 1.75, 0.0, true)
	impact_flash_disc = MeshInstance3D.new()
	var if_mesh := PlaneMesh.new()
	if_mesh.size = Vector2(3.6, 2.8)
	impact_flash_disc.mesh = if_mesh
	impact_flash_disc.material_override = impact_flash_mat
	impact_flash_disc.position = Vector3(0.0, 0.05, 0.0)
	world_root.add_child(impact_flash_disc)
	impact_flash_disc.position = Vector3(0.0, 0.05, 0.35)
	impact_flash_disc.visible = false

	# 8 wrapped 3D Christmas gift boxes
	var gift_palettes := [
		[Color("DC2626"), Color("FDE047")],
		[Color("15803D"), Color("F8E3A3")],
		[Color("1D4ED8"), Color("E2E8F0")],
		[Color("7C3AED"), Color("FACC15")],
	]
	for i in range(8):
		var gnode := Node3D.new()
		impact_root.add_child(gnode)
		var pal = gift_palettes[i % gift_palettes.size()]
		var bmat := _make_mat(pal[0], 0.28, 0.06)
		var rmat := _make_mat(pal[1], 0.22, 0.65)
		var sz := rng.randf_range(0.32, 0.44)
		_add_box(gnode, Vector3.ZERO, Vector3(sz, sz * 0.92, sz), bmat)
		_add_box(gnode, Vector3.ZERO, Vector3(sz + 0.03, sz * 0.96, sz * 0.22), rmat)
		_add_box(gnode, Vector3.ZERO, Vector3(sz * 0.22, sz * 0.96, sz + 0.03), rmat)
		_add_sphere(gnode, Vector3(0.0, sz * 0.50, 0.0), sz * 0.14, rmat, Vector3(1.5, 0.8, 0.8), 10)
		gnode.visible = false
		var ang := (float(i) / 8.0) * TAU + rng.randf_range(-0.18, 0.18)
		gifts.append({
			"node": gnode,
			"vx": cos(ang) * rng.randf_range(3.2, 4.9),
			"vy": rng.randf_range(3.2, 5.4),
			"vz": sin(ang) * rng.randf_range(1.6, 3.0),
			"rot_spd": Vector3(rng.randf_range(-8, 8), rng.randf_range(-9, 9), rng.randf_range(-8, 8)),
		})

	# 6 spinning metallic gold jingle bells
	var bell_mat := _make_mat(Color("FFD447"), 0.18, 0.92, Color("E59F1C"), 0.25)
	for i in range(6):
		var bnode := _add_sphere(impact_root, Vector3.ZERO, 0.17, bell_mat, Vector3.ONE, 14)
		bnode.visible = false
		var ang := (float(i) / 6.0) * TAU + 0.35
		bells.append({
			"node": bnode,
			"vx": cos(ang) * rng.randf_range(2.6, 4.6),
			"vy": rng.randf_range(3.8, 5.8),
			"vz": sin(ang) * rng.randf_range(1.4, 2.6),
			"spin": rng.randf_range(6.0, 12.0),
		})

	# 4 festive candy canes
	var cane_white := _make_mat(Color("FFFFFF"), 0.22, 0.05)
	var cane_red := _make_mat(Color("E11D48"), 0.22, 0.05)
	for i in range(4):
		var cnode := Node3D.new()
		impact_root.add_child(cnode)
		_add_cyl(cnode, Vector3(0.0, 0.0, 0.0), 0.055, 0.055, 0.56, cane_white, Vector3.ZERO, 10)
		for s in range(3):
			_add_cyl(cnode, Vector3(0.0, -0.16 + float(s) * 0.16, 0.0), 0.06, 0.06, 0.07, cane_red, Vector3.ZERO, 10)
		_add_torus(cnode, Vector3(0.11, 0.26, 0.0), 0.06, 0.14, cane_red, Vector3(90, 0, 0))
		cnode.visible = false
		var ang := (float(i) / 4.0) * TAU + 0.72
		canes.append({
			"node": cnode,
			"vx": cos(ang) * rng.randf_range(2.9, 4.4),
			"vy": rng.randf_range(3.6, 5.4),
			"vz": sin(ang) * rng.randf_range(1.2, 2.2),
			"rot_spd": Vector3(rng.randf_range(-9, 9), rng.randf_range(-7, 7), rng.randf_range(-10, 10)),
		})

	# 24 crisp 3D snow chunks
	var snow_mat := _make_mat(Color("F4FAFF"), 0.55, 0.0, Color("CBEAFF"), 0.28)
	for i in range(24):
		var sn := _add_sphere(impact_root, Vector3.ZERO, rng.randf_range(0.075, 0.155), snow_mat, Vector3(1.1, 0.85, 1.0), 10)
		sn.visible = false
		var ang := (float(i) / 24.0) * TAU + rng.randf_range(-0.2, 0.2)
		snow_chunks.append({
			"node": sn,
			"vx": cos(ang) * rng.randf_range(2.0, 5.6),
			"vy": rng.randf_range(2.0, 5.8),
			"vz": sin(ang) * rng.randf_range(1.5, 3.2),
		})

	# 5 orbiting golden dizzy stars around Rudolph's antlers after crash
	stars_root = Node3D.new()
	world_root.add_child(stars_root)
	var star_mat := _make_mat(Color("FFE85E"), 0.15, 0.7, Color("FFC72C"), 1.9)
	for i in range(5):
		var st := Node3D.new()
		var pm1 := _add_box(st, Vector3.ZERO, Vector3(0.22, 0.22, 0.06), star_mat, Vector3(0, 0, 0))
		var pm2 := _add_box(st, Vector3.ZERO, Vector3(0.22, 0.22, 0.06), star_mat, Vector3(0, 0, 45))
		pm1.scale = Vector3(1, 1, 1)
		pm2.scale = Vector3(1, 1, 1)
		stars_root.add_child(st)
		dizzy_stars.append(st)
	stars_root.visible = false


func _ease_out_cubic(t: float) -> float:
	var x := clampf(t, 0.0, 1.0)
	return 1.0 - pow(1.0 - x, 3.0)


func _ease_in_quad(t: float) -> float:
	var x := clampf(t, 0.0, 1.0)
	return x * x


func _actor_pos_for_time(t_norm_approach: float) -> Vector3:
	return Vector3(4.2, 1.85, -1.6).lerp(Vector3(0.0, 0.10, 0.35), _ease_in_quad(t_norm_approach))


func set_frame_pose(idx: int) -> void:
	# Exact clear frame at the end
	if idx >= TOTAL_FRAMES - 1:
		actor_root.visible = false
		trail_root.visible = false
		impact_root.visible = false
		impact_flash_disc.visible = false
		stars_root.visible = false
		contact_shadow.visible = false
		return

	actor_root.visible = true
	contact_shadow.visible = true

	var pos := Vector3(0.0, 0.0, 0.35)
	var rot_deg := Vector3(0.0, 26.0, 0.0)
	var scl := Vector3.ONE
	var gallop_phase := float(idx) * 0.92
	var neck_pitch := 0.0
	var right_arm_rot := Vector3(0, 0, 0)
	var hat_lift := 0.0
	var hat_tilt := 0.0
	var nose_boost := 1.4

	if idx < IMPACT_FRAME:
		# Phase 1: High-speed swoop-in charge (frames 0..10)
		var p := float(idx) / float(IMPACT_FRAME)
		pos = _actor_pos_for_time(p)
		rot_deg = Vector3(3.0, 26.0 + (1.0 - p) * 10.0, 10.0 + p * 8.0)
		scl = Vector3(1.04 + p * 0.06, 0.96 - p * 0.03, 0.96)
		neck_pitch = 14.0
		right_arm_rot = Vector3(8.0, 0.0, -14.0 + sin(float(idx) * 0.9) * 16.0)
		hat_tilt = 12.0 * p
		nose_boost = 1.35 + p * 1.35
		contact_shadow_mat.set_shader_parameter("opacity", 0.06 + p * 0.24)
		contact_shadow.position = Vector3(pos.x, 0.02, pos.z)
		contact_shadow.scale = Vector3(0.55 + p * 0.45, 1.0, 0.45 + p * 0.35)

		# Streaming golden/icy trail puffs
		trail_root.visible = true
		for td in trail_puffs:
			var tp := p - float(td["lag"])
			var node: MeshInstance3D = td["node"]
			if tp <= 0.0:
				node.visible = false
			else:
				node.visible = true
				var ppos := _actor_pos_for_time(tp)
				node.position = ppos + td["offset"]
				var sc := float(td["base_scale"]) * clampf((1.0 - (p - tp) * 1.45), 0.1, 1.0)
				node.scale = Vector3.ONE * sc
	elif idx == IMPACT_FRAME:
		# Phase 2: EXACT IMPACT FRAME (frame 11, 367ms) — punchy squash & splay!
		pos = Vector3(0.0, -0.02, 0.35)
		rot_deg = Vector3(4.0, 24.0, 8.0)
		scl = Vector3(1.24, 0.72, 1.18)
		neck_pitch = 22.0
		right_arm_rot = Vector3(22.0, 0.0, -40.0)
		hat_lift = 0.03
		hat_tilt = 18.0
		nose_boost = 2.85
		contact_shadow_mat.set_shader_parameter("opacity", 0.40)
		contact_shadow.position = Vector3(0.0, 0.02, 0.35)
		contact_shadow.scale = Vector3(1.22, 1.0, 0.98)
		trail_root.visible = false
	elif idx <= 17:
		# Phase 3: Elastic rebound hold & dizzy stars (frames 12..17)
		var rp := float(idx - IMPACT_FRAME) / 6.0
		var bounce := sin(rp * PI)
		pos = Vector3(-0.08 * rp, 0.0 + bounce * 0.22, 0.35)
		rot_deg = Vector3(2.0 * (1.0 - rp), 24.0 - rp * 6.0, 8.0 - rp * 14.0)
		var sy := lerpf(0.72, 1.10, _ease_out_cubic(rp * 1.4)) if rp < 0.5 else lerpf(1.10, 0.96, (rp - 0.5) * 2.0)
		var sxz := 1.0 / sqrt(maxf(sy, 0.6))
		scl = Vector3(sxz, sy, sxz)
		neck_pitch = -6.0 + bounce * 10.0
		right_arm_rot = Vector3(26.0, 0.0, -46.0 + rp * 20.0)
		hat_lift = bounce * 0.20
		hat_tilt = -14.0 * bounce
		nose_boost = 2.4 - rp * 0.8
		contact_shadow_mat.set_shader_parameter("opacity", 0.34 - rp * 0.12)
		contact_shadow.position = Vector3(pos.x, 0.02, pos.z)
		contact_shadow.scale = Vector3(1.12 - bounce * 0.15, 1.0, 0.88 - bounce * 0.12)
		trail_root.visible = false
	else:
		# Phase 4: Comedic bounce-off arching cleanly to upper-left (frames 18..40)
		var ep := float(idx - 18) / 21.0
		var ep_clamped := clampf(ep, 0.0, 1.0)
		pos = Vector3(-0.08, 0.06, 0.35).lerp(Vector3(-6.4, 1.85, 0.8), ep_clamped)
		pos.y += sin(ep_clamped * PI) * 0.58
		rot_deg = Vector3(-3.0, 18.0 - ep_clamped * 10.0, -10.0 - ep_clamped * 18.0)
		scl = Vector3.ONE * maxf(0.01, 1.0 - maxf(0.0, ep_clamped - 0.72) / 0.28)
		neck_pitch = -8.0
		right_arm_rot = Vector3(16.0, 0.0, -24.0 + sin(ep_clamped * 14.0) * 14.0)
		hat_lift = sin(ep_clamped * PI) * 0.10
		hat_tilt = -8.0
		nose_boost = 1.6
		contact_shadow_mat.set_shader_parameter("opacity", maxf(0.0, 0.20 * (1.0 - ep_clamped * 1.8)))
		contact_shadow.position = Vector3(pos.x, 0.02, pos.z)
		contact_shadow.scale = Vector3(maxf(0.1, 0.85 * (1.0 - ep_clamped * 0.6)), 1.0, 0.7)
		trail_root.visible = false
		if ep >= 0.98:
			actor_root.visible = false
			contact_shadow.visible = false

	actor_root.position = pos
	actor_root.rotation_degrees = rot_deg
	actor_root.scale = scl
	neck_pivot.rotation_degrees = Vector3(0.0, 0.0, neck_pitch)
	tail_pivot.rotation_degrees = Vector3(0.0, 0.0, sin(gallop_phase * 1.6) * 20.0)
	right_arm_pivot.rotation_degrees = right_arm_rot
	hat_root.position = Vector3(0.0, 0.19 + hat_lift, 0.0)
	hat_root.rotation_degrees = Vector3(0.0, 0.0, hat_tilt)
	pom_node.position = Vector3(0.42 + sin(gallop_phase) * 0.04, 0.38 - absf(hat_tilt) * 0.004, 0.0)

	# Glowing red nose intensity
	nose_mat.emission_energy_multiplier = nose_boost
	nose_light.light_energy = nose_boost * 0.9
	nose_halo.scale = Vector3.ONE * (0.95 + nose_boost * 0.11)

	# Leg poses: gallop during approach/exit, dramatic splay on crash
	if idx == IMPACT_FRAME:
		leg_pivots[0].rotation_degrees = Vector3(14.0, 0.0, 56.0)
		leg_pivots[1].rotation_degrees = Vector3(-14.0, 0.0, 48.0)
		leg_pivots[2].rotation_degrees = Vector3(14.0, 0.0, -56.0)
		leg_pivots[3].rotation_degrees = Vector3(-14.0, 0.0, -48.0)
	else:
		var amp := 38.0 if idx < IMPACT_FRAME else 28.0
		var sw := sin(gallop_phase) * amp
		leg_pivots[0].rotation_degrees = Vector3(0.0, 0.0, 18.0 + sw)
		leg_pivots[1].rotation_degrees = Vector3(0.0, 0.0, 12.0 + sw * 0.8)
		leg_pivots[2].rotation_degrees = Vector3(0.0, 0.0, -18.0 - sw)
		leg_pivots[3].rotation_degrees = Vector3(0.0, 0.0, -12.0 - sw * 0.8)

	# Orbiting golden dizzy stars after impact (frames 12..33)
	if idx >= 12 and idx <= 33 and actor_root.visible:
		stars_root.visible = true
		stars_root.position = pos + Vector3(-0.98, 2.28, 0.05)
		var sp := float(idx - 12) / 21.0
		var star_scale := clampf(sin(sp * PI) * 1.4, 0.0, 1.0)
		for i in range(dizzy_stars.size()):
			var a := (float(i) / float(dizzy_stars.size())) * TAU + float(idx - 12) * 0.42
			var st := dizzy_stars[i]
			st.position = Vector3(cos(a) * 0.62, sin(a * 2.0) * 0.12, sin(a) * 0.42)
			st.rotation_degrees = Vector3(0.0, float(idx) * 18.0, float(i) * 32.0)
			st.scale = Vector3.ONE * star_scale
	else:
		stars_root.visible = false

	# Impact burst props (active from frame 11 through frame 40)
	if idx < IMPACT_FRAME:
		impact_root.visible = false
		impact_flash_disc.visible = false
	else:
		impact_root.visible = true
		var dt := float(idx - IMPACT_FRAME) / FPS
		var bt := dt + 0.14
		var fade_tail := clampf(1.0 - maxf(0.0, (float(idx) - 31.0) / 9.0), 0.0, 1.0)

		# Sleek shockwave rings (0.0 .. 0.44s)
		if dt < 0.44:
			var wp := dt / 0.44
			var ewp := _ease_out_cubic(wp)
			shockwave_outer.visible = true
			shockwave_outer.scale = Vector3(0.85 + ewp * 3.0, 0.25, 0.85 + ewp * 2.3)
			shockwave_outer_mat.albedo_color = Color(0.92, 0.98, 1.0, (1.0 - wp) * 0.88)
			shockwave_gold.visible = true
			shockwave_gold.scale = Vector3(0.65 + ewp * 2.3, 0.25, 0.65 + ewp * 1.8)
			shockwave_gold_mat.albedo_color = Color(1.0, 0.90, 0.50, (1.0 - wp) * 0.92)
		else:
			shockwave_outer.visible = false
			shockwave_gold.visible = false

		# Feathered center flash glow (frames 11..15)
		if dt < 0.16:
			var fp := dt / 0.16
			impact_flash_disc.visible = true
			impact_flash_disc.scale = Vector3(0.95 + fp * 1.25, 1.0, 0.80 + fp * 1.05)
			impact_flash_mat.set_shader_parameter("opacity", (1.0 - fp) * 0.78)
		else:
			impact_flash_disc.visible = false

		# Gifts ballistic burst (pre-seeded outward so Frame 11 already explodes visibly!)
		var g := 9.8
		for gd in gifts:
			var node: Node3D = gd["node"]
			node.visible = fade_tail > 0.01
			var py := 0.35 + float(gd["vy"]) * bt - 0.5 * g * bt * bt
			if py < -0.35:
				py = -0.35
			node.position = Vector3(float(gd["vx"]) * bt, py, float(gd["vz"]) * bt)
			node.rotation = gd["rot_spd"] * bt
			node.scale = Vector3.ONE * fade_tail

		# Gold bells burst
		for bd in bells:
			var node: Node3D = bd["node"]
			node.visible = fade_tail > 0.01
			var py := 0.45 + float(bd["vy"]) * bt - 0.5 * g * bt * bt
			node.position = Vector3(float(bd["vx"]) * bt, maxf(-0.25, py), float(bd["vz"]) * bt)
			node.scale = Vector3.ONE * fade_tail

		# Candy canes burst
		for cd in canes:
			var node: Node3D = cd["node"]
			node.visible = fade_tail > 0.01
			var py := 0.4 + float(cd["vy"]) * dt - 0.5 * g * dt * dt
			node.position = Vector3(float(cd["vx"]) * dt, maxf(-0.4, py), float(cd["vz"]) * dt)
			node.rotation = cd["rot_spd"] * dt
			node.scale = Vector3.ONE * fade_tail

		# Snow chunks radial puff
		for sd in snow_chunks:
			var node: Node3D = sd["node"]
			var snow_fade := clampf(1.0 - dt / 0.72, 0.0, 1.0)
			node.visible = snow_fade > 0.02
			var py := 0.25 + float(sd["vy"]) * dt - 0.5 * 8.4 * dt * dt
			node.position = Vector3(float(sd["vx"]) * dt, maxf(0.05, py), float(sd["vz"]) * dt)
			node.scale = Vector3.ONE * snow_fade


func _process(_delta: float) -> void:
	tick_counter += 1
	if phase == "warmup":
		if tick_counter >= 4:
			phase = "set_pose"
			tick_counter = 0
		return

	if phase == "set_pose":
		set_frame_pose(frame_idx)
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

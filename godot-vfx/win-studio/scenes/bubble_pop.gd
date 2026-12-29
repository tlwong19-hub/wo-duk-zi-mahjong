extends "res://common/win_base.gd"

var hero_bubble: MeshInstance3D
var hero_sm: ShaderMaterial
var core_star: Node3D
var crown_bubbles: Array[Dictionary] = []
var ring_cyan: MeshInstance3D
var ring_cyan_mat: StandardMaterial3D
var ring_pink: MeshInstance3D
var ring_pink_mat: StandardMaterial3D
var mini_bubbles: Array[Dictionary] = []
var stars: Array[Dictionary] = []


func _get_seed() -> int:
	return 556677


func _make_iridescent_mat(base_alpha: float = 0.78) -> ShaderMaterial:
	var sm := ShaderMaterial.new()
	var sh := Shader.new()
	sh.code = """
shader_type spatial;
render_mode unshaded, blend_mix, cull_back;
uniform float opacity = 0.78;
uniform float shift = 0.0;
void fragment() {
	vec3 n = normalize(NORMAL);
	vec3 v = normalize(VIEW);
	float ndv = clamp(dot(n, v), 0.0, 1.0);
	float fres = pow(1.0 - ndv, 1.65);
	float hue = fract(n.y * 0.45 + n.x * 0.35 + shift + fres * 0.55);
	vec3 rainbow = 0.62 + 0.38 * cos(6.28318 * (hue + vec3(0.0, 0.33, 0.67)));
	float spec = pow(clamp(dot(n, normalize(vec3(-0.45, 0.65, 0.62))), 0.0, 1.0), 18.0);
	ALBEDO = mix(rainbow, vec3(1.0), fres * 0.35 + spec * 0.9);
	ALPHA = clamp((0.36 + fres * 0.62 + spec * 0.6) * opacity, 0.0, 1.0);
}
"""
	sm.shader = sh
	sm.set_shader_parameter("opacity", base_alpha)
	return sm


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.05, 9.8), Vector3(0.0, 1.15, 0.0), 39.0)
	key_light.light_color = Color(0.96, 0.98, 1.0)
	key_light.light_energy = 2.0
	rim_light.light_color = Color(1.0, 0.76, 0.94)
	rim_light.light_energy = 1.5
	add_glint_light(Vector3(-1.5, 3.2, 4.4), Color("7DD3FC"), 2.2)
	add_glint_light(Vector3(1.5, 2.2, 4.2), Color("F9A8D4"), 2.2)

	hero_sm = _make_iridescent_mat(0.92)
	hero_bubble = _add_sphere(world_root, Vector3(0.0, 1.18, 0.0), 1.38, hero_sm, Vector3.ONE, 32)

	var cyan_mat := _make_mat(Color("7DD3FC"), 0.12, 0.12, Color("38BDF8"), 0.92)
	var pink_mat := _make_mat(Color("F9A8D4"), 0.12, 0.12, Color("EC4899"), 0.92)
	var violet_mat := _make_mat(Color("C4B5FD"), 0.12, 0.12, Color("8B5CF6"), 0.88)
	var lemon_mat := _make_mat(Color("FEF08A"), 0.10, 0.10, Color("FACC15"), 1.05)
	var mint_mat := _make_mat(Color("6EE7B7"), 0.12, 0.12, Color("10B981"), 0.86)
	var white_pearl := _make_mat(Color("FFFFFF"), 0.08, 0.04, Color("E0F2FE"), 1.45)

	# Solid glossy burst core & splash crown visible right at f07 for rich silhouette (opaque_px >= 10000)
	core_star = Node3D.new()
	core_star.position = Vector3(0.0, 1.18, 0.12)
	world_root.add_child(core_star)
	_add_sphere(core_star, Vector3.ZERO, 0.62, white_pearl, Vector3.ONE, 20)
	_add_torus(core_star, Vector3.ZERO, 0.88, 1.06, pink_mat, Vector3(72.0, 20.0, 0.0), 32)
	_add_torus(core_star, Vector3.ZERO, 1.12, 1.28, cyan_mat, Vector3(-62.0, -18.0, 0.0), 32)
	core_star.visible = false

	var pmats := [pink_mat, cyan_mat, violet_mat, lemon_mat, mint_mat]
	for i in range(12):
		var ang := (float(i) / 12.0) * TAU
		var cb := _add_sphere(world_root, Vector3.ZERO, rng.randf_range(0.28, 0.42), pmats[i % pmats.size()], Vector3.ONE, 16)
		cb.visible = false
		crown_bubbles.append({
			"node": cb,
			"ang": ang,
			"rad": rng.randf_range(1.1, 1.9),
		})

	ring_cyan_mat = _make_mat(Color("67E8F9"), 0.12, 0.0, Color("38BDF8"), 1.65, 0.0, true)
	ring_cyan = _add_torus(world_root, Vector3(0.0, 1.18, -0.25), 1.38, 1.54, ring_cyan_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_cyan.visible = false

	ring_pink_mat = _make_mat(Color("F472B6"), 0.12, 0.0, Color("EC4899"), 1.60, 0.0, true)
	ring_pink = _add_torus(world_root, Vector3(0.0, 1.18, -0.35), 1.20, 1.32, ring_pink_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_pink.visible = false

	# 24 glossy pastel rainbow mini bubbles
	for i in range(24):
		var mb := _add_sphere(world_root, Vector3.ZERO, rng.randf_range(0.16, 0.28), pmats[i % pmats.size()], Vector3.ONE, 14)
		mb.visible = false
		var ang := (float(i) / 24.0) * TAU + rng.randf_range(-0.14, 0.14)
		mini_bubbles.append({
			"node": mb,
			"rad": rng.randf_range(1.65, 3.15),
			"phase": ang,
			"speed": rng.randf_range(0.9, 1.6),
			"lift": rng.randf_range(0.1, 0.55),
		})

	# 16 3D star prisms erupting outward
	for i in range(16):
		var sm: Material = lemon_mat if i % 2 == 0 else white_pearl
		var st := _add_prism(world_root, Vector3.ZERO, Vector3(0.22, 0.42, 0.16), sm)
		st.visible = false
		var ang := (float(i) / 16.0) * TAU + 0.16
		stars.append({
			"node": st,
			"rad": rng.randf_range(1.8, 3.25),
			"phase": ang,
			"rot": Vector3(rng.randf_range(-8, 8), rng.randf_range(-10, 10), rng.randf_range(-8, 8)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		hero_bubble.visible = false
		core_star.visible = false
		ring_cyan.visible = false
		ring_pink.visible = false
		for cd in crown_bubbles:
			var n: Node3D = cd["node"]
			n.visible = false
		for md in mini_bubbles:
			var n: Node3D = md["node"]
			n.visible = false
		for sd in stars:
			var n: Node3D = sd["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var t := float(idx) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	hero_sm.set_shader_parameter("shift", t * 0.45)
	set_shadow(Vector3.ZERO, 1.0, 0.7, 0.0)

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		hero_bubble.visible = true
		var wobble := 1.0 + sin(p * PI * 3.0) * 0.06
		hero_bubble.scale = Vector3(wobble, 1.0 / wobble, 1.0) * lerpf(0.38, 1.16, _ease_out_cubic(p))
		hero_sm.set_shader_parameter("opacity", 0.92)
		core_star.visible = false
		ring_cyan.visible = false
		ring_pink.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	# Pop! Giant bubble vanishes quickly after a crisp flash ring while burst crown & pastel orbs explode
	hero_bubble.visible = dt < 0.14
	if hero_bubble.visible:
		hero_bubble.scale = Vector3.ONE * (1.20 + dt * 2.2)
		hero_sm.set_shader_parameter("opacity", maxf(0.0, (1.0 - dt / 0.14) * 0.85))

	core_star.visible = tail > 0.01
	var cs := lerpf(1.18, 0.88, _ease_out_cubic(minf(1.0, dt / 0.6))) * tail
	core_star.scale = Vector3.ONE * cs
	core_star.rotation_degrees = Vector3(dt * 48.0, dt * 86.0, dt * 32.0)

	if dt < 0.86:
		var wp := dt / 0.86
		ring_cyan.visible = true
		ring_cyan.scale = Vector3.ONE * (0.76 + _ease_out_cubic(wp) * 1.80)
		ring_cyan_mat.albedo_color = Color(0.40, 0.91, 0.98, (1.0 - wp) * 0.92)
	else:
		ring_cyan.visible = false

	if dt > 0.10 and dt < 0.96:
		var wp2 := (dt - 0.10) / 0.86
		ring_pink.visible = true
		ring_pink.scale = Vector3.ONE * (0.68 + _ease_out_cubic(wp2) * 1.72)
		ring_pink_mat.albedo_color = Color(0.96, 0.45, 0.71, (1.0 - wp2) * 0.88)
	else:
		ring_pink.visible = false

	var spread := 0.52 + 0.48 * _ease_out_cubic(dt / 0.40)
	for cd in crown_bubbles:
		var node: Node3D = cd["node"]
		node.visible = tail > 0.01
		var ang: float = float(cd["ang"]) + dt * 0.8
		var r: float = float(cd["rad"]) * spread
		node.position = Vector3(cos(ang) * r, 1.18 + sin(ang) * r * 0.72, 0.25 + sin(ang * 2.0) * 0.28)
		node.scale = Vector3.ONE * (tail * (1.08 - minf(0.45, dt * 0.28)))

	var mspread := 0.36 + 0.64 * _ease_out_cubic(dt / 0.42)
	for md in mini_bubbles:
		var node: Node3D = md["node"]
		node.visible = tail > 0.01
		var ang: float = float(md["phase"]) + dt * float(md["speed"]) * 0.55
		var r: float = float(md["rad"]) * mspread
		node.position = Vector3(
			cos(ang) * r,
			1.18 + sin(ang) * r * 0.64 + dt * float(md["lift"]),
			cos(ang * 2.0) * 0.38
		)
		node.scale = Vector3.ONE * tail

	for sd in stars:
		var node: Node3D = sd["node"]
		node.visible = tail > 0.01
		var ang: float = float(sd["phase"]) - dt * 1.15
		var r: float = float(sd["rad"]) * mspread
		node.position = Vector3(
			cos(ang) * r,
			1.18 + sin(ang) * r * 0.68,
			0.30 + sin(ang * 2.0) * 0.35
		)
		node.rotation = sd["rot"] * (dt + 0.12)
		node.scale = Vector3.ONE * tail

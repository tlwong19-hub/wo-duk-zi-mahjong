extends "res://common/win_base.gd"

var taiji_root: Node3D
var dragon_ring: Node3D
var seal_root: Node3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var ring_ink: MeshInstance3D
var ring_ink_mat: StandardMaterial3D
var shards: Array[Dictionary] = []


func _get_seed() -> int:
	return 168888


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.05, 9.8), Vector3(0.0, 1.12, 0.0), 39.0)
	key_light.light_color = Color(1.0, 0.94, 0.80)
	key_light.light_energy = 2.0
	rim_light.light_color = Color(1.0, 0.84, 0.42)
	rim_light.light_energy = 1.4
	add_glint_light(Vector3(-1.5, 3.4, 4.5), Color("FFF3B0"), 2.4)

	var ink_black := _make_mat(Color("1E293B"), 0.22, 0.30, Color("334155"), 0.14)
	var pearl_ivory := _make_mat(Color("F8FAFC"), 0.20, 0.08, Color("F1F5F9"), 0.25)
	var gold_mat := _make_mat(Color("FACC15"), 0.16, 0.44, Color("F59E0B"), 0.48)
	var seal_red := _make_mat(Color("DC2626"), 0.22, 0.12, Color("EF4444"), 0.65)

	# 3D Yin-Yang Taiji Medallion
	taiji_root = Node3D.new()
	taiji_root.position = Vector3(0.0, 1.18, 0.0)
	world_root.add_child(taiji_root)

	_add_torus(taiji_root, Vector3.ZERO, 1.24, 1.42, gold_mat, Vector3(90.0, 0.0, 0.0), 32)
	_add_cyl(taiji_root, Vector3(0.0, 0.0, -0.04), 1.24, 1.24, 0.20, pearl_ivory, Vector3(90.0, 0.0, 0.0), 32)
	# Crisp circular Yin-Yang Taiji shader disc (no square corners poking out of gold ring)
	var taiji_sm := ShaderMaterial.new()
	var taiji_sh := Shader.new()
	taiji_sh.code = """
shader_type spatial;
render_mode unshaded, cull_disabled;
void fragment() {
	vec2 p = UV - vec2(0.5);
	float r = length(p);
	if (r > 0.5) discard;
	float edge = smoothstep(0.0, 0.008, p.x);
	bool is_black = (p.x < 0.0);
	float d_top = length(p - vec2(0.0, -0.25));
	float d_bot = length(p - vec2(0.0, 0.25));
	if (d_top < 0.25) is_black = false;
	if (d_bot < 0.25) is_black = true;
	if (d_top < 0.082) is_black = true;
	if (d_bot < 0.082) is_black = false;
	vec3 col = is_black ? vec3(0.08, 0.11, 0.17) : vec3(0.97, 0.98, 0.99);
	// Subtle specular rim glow inside disc
	float rim = smoothstep(0.42, 0.50, r);
	col = mix(col, vec3(0.98, 0.86, 0.42), rim * 0.18);
	ALBEDO = col;
	ALPHA = 1.0 - smoothstep(0.488, 0.50, r);
	// avoid unused warning
	ALBEDO += vec3(edge * 0.0);
}
"""
	taiji_sm.shader = taiji_sh
	_add_plane(taiji_root, Vector3(0.0, 0.0, 0.075), Vector2(2.48, 2.48), taiji_sm, Vector3(90.0, 0.0, 0.0))
	_add_plane(taiji_root, Vector3(0.0, 0.0, -0.155), Vector2(2.48, 2.48), taiji_sm, Vector3(-90.0, 0.0, 0.0))

	# Orbiting ink-gold dragon segments
	dragon_ring = Node3D.new()
	dragon_ring.position = Vector3(0.0, 1.18, 0.18)
	world_root.add_child(dragon_ring)
	for i in range(14):
		var ang := (float(i) / 14.0) * TAU * 0.78
		var sz := 0.24 - float(i) * 0.008
		var seg_mat: Material = gold_mat if i % 2 == 0 else ink_black
		var pos := Vector3(cos(ang) * 1.78, sin(ang) * 1.48, sin(ang * 2.0) * 0.35)
		_add_sphere(dragon_ring, pos, sz, seg_mat, Vector3(1.1, 0.9, 0.95), 14)
	# Dragon horns & glowing amber eyes on lead segment
	_add_prism(dragon_ring, Vector3(1.92, 0.22, 0.18), Vector3(0.16, 0.42, 0.12), gold_mat, Vector3(0, 0, -28))
	_add_sphere(dragon_ring, Vector3(1.88, 0.06, 0.24), 0.075, _make_mat(Color("FEF08A"), 0.1, 0.0, Color("FACC15"), 1.8), Vector3.ONE, 10)

	# Crimson-gold imperial seal emblem bursting forward at climax
	seal_root = Node3D.new()
	seal_root.position = Vector3(0.0, 1.18, 0.45)
	world_root.add_child(seal_root)
	_add_box(seal_root, Vector3.ZERO, Vector3(0.92, 0.92, 0.24), seal_red)
	_add_torus(seal_root, Vector3(0.0, 0.0, 0.10), 0.36, 0.44, gold_mat, Vector3(90.0, 0.0, 0.0), 4)
	_add_box(seal_root, Vector3(0.0, 0.0, 0.14), Vector3(0.46, 0.12, 0.05), gold_mat)
	_add_box(seal_root, Vector3(0.0, 0.0, 0.14), Vector3(0.12, 0.46, 0.05), gold_mat)
	seal_root.visible = false

	ring_gold_mat = _make_mat(Color("FDE047"), 0.14, 0.0, Color("FACC15"), 1.6, 0.0, true)
	ring_gold = _add_torus(world_root, Vector3(0.0, 1.18, -0.1), 1.35, 1.44, ring_gold_mat, Vector3(90.0, 0.0, 0.0), 32)
	ring_gold.visible = false

	ring_ink_mat = _make_mat(Color("475569"), 0.22, 0.0, Color("94A3B8"), 0.8, 0.0, true)
	ring_ink = _add_torus(world_root, Vector3(0.0, 1.18, -0.15), 1.05, 1.14, ring_ink_mat, Vector3(90.0, 0.0, 0.0), 32)
	ring_ink.visible = false

	for i in range(16):
		var sm: Material = gold_mat if i % 2 == 0 else ink_black
		var sh := _add_box(world_root, Vector3.ZERO, Vector3(0.24, 0.14, 0.08), sm)
		sh.visible = false
		var ang := (float(i) / 16.0) * TAU + rng.randf_range(-0.16, 0.16)
		shards.append({
			"node": sh,
			"ang": ang,
			"rad": rng.randf_range(1.8, 3.0),
			"rot": Vector3(rng.randf_range(-8, 8), rng.randf_range(-8, 8), rng.randf_range(-10, 10)),
		})


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		taiji_root.visible = false
		dragon_ring.visible = false
		seal_root.visible = false
		ring_gold.visible = false
		ring_ink.visible = false
		for sd in shards:
			var n: Node3D = sd["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var t := float(idx) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	taiji_root.visible = true
	dragon_ring.visible = true
	set_shadow(Vector3.ZERO, 1.0, 0.8, 0.0)

	taiji_root.rotation_degrees = Vector3(sin(t * 2.0) * 8.0, 0.0, -t * 145.0)
	dragon_ring.rotation_degrees = Vector3(12.0, 0.0, t * 185.0)

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		var sc := lerpf(0.32, 1.04, _ease_out_back(p))
		taiji_root.scale = Vector3.ONE * sc
		dragon_ring.scale = Vector3.ONE * sc
		seal_root.visible = false
		ring_gold.visible = false
		ring_ink.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	taiji_root.scale = Vector3.ONE * (1.06 * tail)
	dragon_ring.scale = Vector3.ONE * (1.08 * tail)

	if dt < 0.72:
		seal_root.visible = true
		var sp := _ease_out_back(minf(1.0, dt / 0.22))
		var sf := clampf(1.0 - maxf(0.0, (dt - 0.42) / 0.30), 0.0, 1.0)
		seal_root.scale = Vector3.ONE * (lerpf(2.2, 0.92, sp) * sf)
		seal_root.rotation_degrees = Vector3(0.0, 0.0, lerpf(-18.0, 4.0, sp))
	else:
		seal_root.visible = false

	if dt < 0.82:
		var wp := dt / 0.82
		var ewp := _ease_out_cubic(wp)
		ring_gold.visible = true
		ring_gold.scale = Vector3.ONE * (0.75 + ewp * 1.6)
		ring_gold_mat.albedo_color = Color(0.99, 0.88, 0.28, (1.0 - wp) * 0.92)
		ring_ink.visible = true
		ring_ink.scale = Vector3.ONE * (0.65 + ewp * 1.35)
		ring_ink_mat.albedo_color = Color(0.28, 0.33, 0.41, (1.0 - wp) * 0.85)
	else:
		ring_gold.visible = false
		ring_ink.visible = false

	var spread := _ease_out_cubic(dt / 0.45)
	for sd in shards:
		var node: Node3D = sd["node"]
		node.visible = tail > 0.01
		var ang: float = float(sd["ang"]) + dt * 1.4
		var r: float = float(sd["rad"]) * spread
		node.position = Vector3(cos(ang) * r, 1.18 + sin(ang) * r * 0.65, sin(ang * 2.0) * 0.45)
		node.rotation = sd["rot"] * dt
		node.scale = Vector3.ONE * tail

extends "res://common/win_base.gd"

var pillar: MeshInstance3D
var pillar_mat: StandardMaterial3D
var base_ring: MeshInstance3D
var dragon_root: Node3D
var head_root: Node3D
var pearl: MeshInstance3D
var ring_jade: MeshInstance3D
var ring_jade_mat: StandardMaterial3D
var ring_gold: MeshInstance3D
var ring_gold_mat: StandardMaterial3D
var orbs: Array[Dictionary] = []
var body_segs: Array[Node3D] = []


func _get_seed() -> int:
	return 888999


func _build_scene() -> void:
	configure_camera(Vector3(0.0, 2.10, 10.0), Vector3(0.0, 1.18, 0.0), 39.0)
	key_light.light_color = Color(0.92, 1.0, 0.88)
	key_light.light_energy = 2.05
	rim_light.light_color = Color(0.45, 0.96, 0.78)
	rim_light.light_energy = 1.5
	add_glint_light(Vector3(-1.6, 3.2, 4.4), Color("FDE047"), 2.4)
	add_glint_light(Vector3(1.6, 1.8, 4.2), Color("34D399"), 2.2)

	var jade_mat := _make_mat(Color("10B981"), 0.22, 0.18, Color("059669"), 0.55)
	var jade_bright := _make_mat(Color("6EE7B7"), 0.18, 0.16, Color("10B981"), 0.72)
	var gold_mat := _make_mat(Color("FACC15"), 0.16, 0.42, Color("F59E0B"), 0.62)
	var pearl_mat := _make_mat(Color("FFFBEB"), 0.08, 0.10, Color("FDE047"), 1.65)
	var eye_mat := _make_mat(Color("FEF08A"), 0.10, 0.0, Color("EF4444"), 1.45)

	# Ascending jade-gold energy pillar
	pillar_mat = _make_mat(Color("6EE7B7"), 0.12, 0.0, Color("10B981"), 1.25, 0.40, true)
	pillar = _add_cyl(world_root, Vector3(0.0, 1.12, -0.20), 0.72, 0.98, 2.38, pillar_mat, Vector3.ZERO, 24)
	base_ring = _add_torus(world_root, Vector3(0.0, 0.22, -0.15), 1.02, 1.16, gold_mat, Vector3.ZERO, 32)

	# Coiled 3D Eastern Dragon spiraling upward
	dragon_root = Node3D.new()
	dragon_root.position = Vector3(0.0, 1.05, 0.0)
	world_root.add_child(dragon_root)

	for i in range(22):
		var seg := Node3D.new()
		var frac := float(i) / 21.0
		var r := lerpf(0.18, 0.34, frac)
		var sm: Material = jade_mat if i % 3 != 0 else jade_bright
		_add_sphere(seg, Vector3.ZERO, r, sm, Vector3(1.12, 0.92, 0.92), 14)
		# Golden dorsal ridge spine
		if i % 2 == 0:
			_add_prism(seg, Vector3(0.0, r * 0.95, 0.0), Vector3(0.14, 0.28, 0.12), gold_mat)
		dragon_root.add_child(seg)
		body_segs.append(seg)

	# Sculpted Dragon Head + antlers/horns + whiskers
	head_root = Node3D.new()
	dragon_root.add_child(head_root)
	_add_sphere(head_root, Vector3.ZERO, 0.40, jade_bright, Vector3(1.25, 0.92, 0.96), 16)
	_add_box(head_root, Vector3(0.42, -0.05, 0.0), Vector3(0.56, 0.28, 0.38), jade_mat)
	_add_box(head_root, Vector3(0.40, -0.22, 0.0), Vector3(0.48, 0.12, 0.30), gold_mat)
	# Eyes
	_add_sphere(head_root, Vector3(0.18, 0.16, 0.28), 0.09, eye_mat, Vector3.ONE, 10)
	_add_sphere(head_root, Vector3(0.18, 0.16, -0.28), 0.09, eye_mat, Vector3.ONE, 10)
	# Sweeping gold horns
	_add_cyl(head_root, Vector3(-0.24, 0.46, 0.20), 0.02, 0.07, 0.62, gold_mat, Vector3(22.0, 0.0, 38.0), 10)
	_add_cyl(head_root, Vector3(-0.24, 0.46, -0.20), 0.02, 0.07, 0.62, gold_mat, Vector3(-22.0, 0.0, 38.0), 10)
	# Flowing gold whiskers
	_add_cyl(head_root, Vector3(0.56, -0.08, 0.24), 0.015, 0.03, 0.48, gold_mat, Vector3(42.0, 0.0, -58.0), 8)
	_add_cyl(head_root, Vector3(0.56, -0.08, -0.24), 0.015, 0.03, 0.48, gold_mat, Vector3(-42.0, 0.0, -58.0), 8)

	# Glowing Dragon Pearl floating ahead of snout
	pearl = _add_sphere(world_root, Vector3(0.0, 1.85, 0.62), 0.26, pearl_mat, Vector3.ONE, 18)

	ring_jade_mat = _make_mat(Color("34D399"), 0.12, 0.0, Color("10B981"), 1.65, 0.0, true)
	ring_jade = _add_torus(world_root, Vector3(0.0, 1.15, -0.20), 1.32, 1.46, ring_jade_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_jade.visible = false

	ring_gold_mat = _make_mat(Color("FDE047"), 0.12, 0.0, Color("FACC15"), 1.60, 0.0, true)
	ring_gold = _add_torus(world_root, Vector3(0.0, 1.15, -0.32), 1.15, 1.26, ring_gold_mat, Vector3(90.0, 0.0, 0.0), 36)
	ring_gold.visible = false

	# 16 swirling jade & gold energy orbs
	for i in range(16):
		var om: Material = gold_mat if i % 2 == 0 else jade_bright
		var orb := _add_sphere(world_root, Vector3.ZERO, rng.randf_range(0.11, 0.20), om, Vector3.ONE, 12)
		orb.visible = false
		orbs.append({
			"node": orb,
			"rad": rng.randf_range(1.75, 3.05),
			"phase": (float(i) / 16.0) * TAU,
			"speed": rng.randf_range(1.3, 2.2),
		})


func _position_dragon(t: float, rise: float, tail: float) -> void:
	var n := body_segs.size()
	for i in range(n):
		var frac := float(i) / float(n - 1)
		var ang := frac * TAU * 1.35 + t * 3.1
		var rad := lerpf(1.48, 1.15, frac)
		var y := lerpf(-0.92, 0.85, frac) + rise
		var seg := body_segs[i]
		seg.position = Vector3(cos(ang) * rad, y, sin(ang) * rad * 0.72)
		seg.rotation = Vector3(0.0, -ang + PI * 0.5, 0.0)
		seg.scale = Vector3.ONE * tail
	var h_ang := TAU * 1.35 + t * 3.1
	head_root.position = Vector3(cos(h_ang) * 1.12, 0.90 + rise, sin(h_ang) * 0.80)
	head_root.rotation = Vector3(0.0, -h_ang + PI * 0.5, 0.14)
	head_root.scale = Vector3.ONE * tail


func _apply_frame(idx: int) -> void:
	if idx >= TOTAL_FRAMES - 1:
		pillar.visible = false
		base_ring.visible = false
		dragon_root.visible = false
		pearl.visible = false
		ring_jade.visible = false
		ring_gold.visible = false
		for od in orbs:
			var n: Node3D = od["node"]
			n.visible = false
		set_shadow(Vector3.ZERO, 1.0, 1.0, 0.0)
		return

	var t := float(idx) / FPS
	var tail := clampf(1.0 - maxf(0.0, (float(idx) - 38.0) / 8.0), 0.0, 1.0)
	pillar.visible = true
	base_ring.visible = true
	dragon_root.visible = true
	pearl.visible = true
	set_shadow(Vector3.ZERO, 1.1 * tail, 0.8 * tail, 0.0)

	if idx < CLIMAX_FRAME:
		var p := float(idx) / float(CLIMAX_FRAME)
		var ep := _ease_out_cubic(p)
		pillar.scale = Vector3(0.85, lerpf(0.25, 1.0, ep), 0.85)
		base_ring.scale = Vector3.ONE * lerpf(0.55, 1.05, ep)
		pillar_mat.albedo_color = Color(0.43, 0.91, 0.72, 0.20 + p * 0.25)
		_position_dragon(t, lerpf(-0.65, 0.0, ep), lerpf(0.65, 1.05, ep))
		pearl.position = Vector3(0.0, lerpf(1.0, 1.82, ep), 0.62)
		pearl.scale = Vector3.ONE * lerpf(0.6, 1.05, ep)
		ring_jade.visible = false
		ring_gold.visible = false
		return

	var dt := float(idx - CLIMAX_FRAME) / FPS
	_position_dragon(t, sin(dt * 3.0) * 0.14, tail)
	pillar.scale = Vector3((1.0 + sin(dt * 6.0) * 0.08) * tail, 1.0 * tail, (1.0 + sin(dt * 6.0) * 0.08) * tail)
	base_ring.scale = Vector3.ONE * tail
	pillar_mat.albedo_color = Color(0.43, 0.91, 0.72, 0.42 * tail)
	pearl.position = Vector3(sin(dt * 2.5) * 0.18, 1.82 + cos(dt * 3.2) * 0.10, 0.68)
	pearl.scale = Vector3.ONE * ((1.05 + sin(dt * 10.0) * 0.12) * tail)

	if dt < 0.88:
		var wp := dt / 0.88
		ring_jade.visible = true
		ring_jade.scale = Vector3.ONE * (0.72 + _ease_out_cubic(wp) * 1.80)
		ring_jade_mat.albedo_color = Color(0.20, 0.83, 0.60, (1.0 - wp) * 0.90)
	else:
		ring_jade.visible = false

	if dt > 0.10 and dt < 0.98:
		var wp2 := (dt - 0.10) / 0.88
		ring_gold.visible = true
		ring_gold.scale = Vector3.ONE * (0.64 + _ease_out_cubic(wp2) * 1.72)
		ring_gold_mat.albedo_color = Color(0.99, 0.88, 0.28, (1.0 - wp2) * 0.86)
	else:
		ring_gold.visible = false

	var spread := 0.38 + 0.62 * _ease_out_cubic(dt / 0.40)
	for od in orbs:
		var node: Node3D = od["node"]
		node.visible = tail > 0.01
		var ang: float = float(od["phase"]) + dt * float(od["speed"])
		var r: float = float(od["rad"]) * spread
		node.position = Vector3(
			cos(ang) * r,
			1.18 + sin(ang) * r * 0.66,
			cos(ang * 2.0) * 0.45
		)
		node.scale = Vector3.ONE * tail

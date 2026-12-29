extends Node2D

const SPRITES := preload("res://art/sprites.png")
const PARTS := preload("res://art/parts.png")
const LAND := preload("res://art/island.png")
const TREES := preload("res://art/garden.png")
const OCEAN := preload("res://art/ocean.png")
const SIGNS := preload("res://art/signs.png")
const GLOW := preload("res://art/glow.png")
const POND_SIGN := preload("res://art/pond-sign.png")
const PAINTING := Rect2(681, 345, 46, 46)
const HOME := Vector2(640, 560)
const RIDE_TIME := 3.8

var island: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://island.json"))
var plot: Dictionary = island.plot
var terrain: Array = JSON.parse_string(FileAccess.get_file_as_string("res://art/trees.json"))
var cell := Vector2(plot.cellWidth, plot.cellHeight)
var yard := Rect2(Vector2(plot.left, plot.top), cell * Vector2(plot.width, plot.height))
var furniture: Array = []
var objects: Array = []
var props: Array = []
var labels: Array = []
var received: Array = []

var mode := "walk"
var zone := "home"
var night := false
var reduced := false
var signs := true
var selected := ""
var dragging := ""
var grab := Vector2i.ZERO
var cursor := Vector2.ZERO
var failed_cell := Vector2i(-1, -1)
var failed_time := 0.0
var clock := 0.0
var player := Vector2(640, 582)
var facing := Vector2.DOWN
var moving := false
var step_time := 0.0
var path := PackedVector2Array()
var camera := HOME
var scale_factor := 1.0
var offset := Vector2.ZERO
var visible_area: Rect2
var safe := Rect2(0, 0, 1, 1)
var celebration := Vector2.ZERO
var spark_time := 0.0
var ride := ""
var ride_time := 0.0
var wheel_angle := 0.0
var wind_angle := 0.0
var bird := Vector2(695, 565)

func build_world() -> void:
	for def in terrain:
		props.append({"kind": "tree", "tile": int(def[0]), "at": Vector2(def[1], def[2]),
			"w": def[3], "h": def[4]})
	for id in island.friends:
		var friend: Dictionary = island.friends[id]
		objects.append({"kind": "friend", "id": id, "tile": int(friend.tile),
			"at": Vector2(friend.x, friend.y), "w": 60.0})
		for j in friend.gifts.size():
			var gift: String = friend.gifts[j]
			var spot: Array = friend.spots[j]
			objects.append({"kind": "gift", "id": gift, "tile": int(island.items[gift].tile),
				"owner": id, "at": Vector2(spot[0], spot[1]), "w": 80.0 if gift == "mill" else 58.0})

func make_item(id: String, grid: Vector2i, flipped: bool) -> Dictionary:
	var item: Dictionary = island.items[id]
	var at := yard.position + (Vector2(grid) + Vector2(item.size * 0.5, item.size)) * cell
	var sizes := {"tree": 67, "apple": 65, "ball": 52, "balloon": 62}
	return {"kind": "home", "id": id, "tile": int(item.tile), "at": at,
		"w": 114.0 if item.size == 2 else float(sizes.get(id, 58)),
		"flipped": flipped, "grid": grid, "size": int(item.size)}

func set_furniture(layout: Array) -> void:
	furniture.clear()
	for pos in layout:
		furniture.append(make_item(pos.id, Vector2i(pos.col, pos.row), pos.flipped))
	bird = Vector2(695, 565)
	for item in furniture:
		if item.at.distance_to(bird) < item.w:
			bird = Vector2(622, 404)
			break

func cell_at(p: Vector2) -> Vector2i:
	return Vector2i(((p - yard.position) / cell).floor())

func at_cell(grid: Vector2i) -> String:
	for item in furniture:
		if Rect2i(item.grid, Vector2i.ONE * item.size).has_point(grid):
			return item.id
	return ""

func fits(id: String, grid: Vector2i) -> bool:
	var n := int(island.items[id].size)
	if grid.x < 0 or grid.y < 0 or grid.x + n > plot.width or grid.y + n > plot.height:
		return false
	for item in furniture:
		if item.id != id and Rect2i(item.grid, Vector2i.ONE * item.size).intersects(Rect2i(grid, Vector2i.ONE * n)):
			return false
	return true

func update_view() -> void:
	var view := get_viewport_rect().size
	var field := Rect2(safe.position * view, safe.size * view)
	var focus := camera
	if mode == "walk":
		scale_factor = minf(minf(view.x / 304, view.y / 330), maxf(view.x / 548, view.y / 465))
		offset = (view * 0.5 - focus * scale_factor).round()
	else:
		scale_factor = minf(field.size.x / (yard.size.x + 22), field.size.y / (yard.size.y + 26))
		offset = (field.get_center() - HOME * scale_factor).round()
	scale_factor = maxf(scale_factor, 0.1)
	visible_area = Rect2(-offset / scale_factor, view / scale_factor)

func _world(origin := Vector2.ZERO, angle := 0.0, flip := false) -> void:
	var factor := Vector2(-1, 1) if flip else Vector2.ONE
	draw_set_transform(offset + origin * scale_factor, angle, factor * scale_factor)

func _tile(tile: int, at: Vector2, w: float, color := Color.WHITE) -> void:
	var source := Rect2((tile % 8) * 96, (tile / 8) * 96, 96, 96)
	draw_texture_rect_region(SPRITES, Rect2(at - Vector2(w / 2, w), Vector2.ONE * w), source, color)

func _shadow(at: Vector2, w: float) -> void:
	draw_set_transform(offset + at * scale_factor, 0.0, scale_factor * Vector2(1, 0.26))
	draw_circle(Vector2.ZERO, w * 0.39, Color("244c4149"))
	_world()

func _landscape() -> void:
	_world()
	var first := (visible_area.position / 512).floor() * 512
	for x in range(first.x, ceili(visible_area.end.x), 512):
		for y in range(first.y, ceili(visible_area.end.y), 512):
			draw_texture(OCEAN, Vector2(x, y))
	if not reduced:
		for i in range(72):
			var p := Vector2(fmod(i * 131.4 + clock * 4, 1480) - 100, (i * 277) % 1280 - 80)
			if visible_area.has_point(p):
				var ink := Color(1, 1, 0.9, 0.34 + sin(clock * 3 + i) * 0.3)
				draw_line(p + Vector2(-6, 0), p + Vector2(4, 0), ink, 2)
				draw_line(p + Vector2(5, -2), p + Vector2(10, -2), ink, 1)
	draw_texture(LAND, Vector2.ZERO)

func _editing() -> void:
	draw_rect(visible_area, Color("142f4b46"))
	var drop := cell_at(cursor) - grab
	for y in range(plot.height):
		for x in range(plot.width):
			var coordinate := Vector2i(x, y)
			var id := at_cell(coordinate)
			var rect := Rect2(yard.position + Vector2(coordinate) * cell, cell).grow(-1.5)
			var color := Color("fef4c691") if id.is_empty() else Color("fff3bfc4")
			if id == selected and selected != "":
				color = Color("ffe570ec")
			if dragging != "":
				var n := int(island.items[dragging].size)
				if Rect2i(drop, Vector2i.ONE * n).has_point(coordinate):
					color = Color("91ffb5dd") if fits(dragging, drop) else Color("ff958ae1")
			if failed_time > 0 and coordinate == failed_cell:
				color = Color("ff958ae1")
			draw_rect(rect, color)
			draw_rect(rect, Color("fffbe5"), false, 1.5)
			if id == "" and selected != "" and fits(selected, coordinate):
				draw_line(rect.get_center() - Vector2(4, 0), rect.get_center() + Vector2(4, 0), Color("639668"), 2)
				draw_line(rect.get_center() - Vector2(0, 4), rect.get_center() + Vector2(0, 4), Color("639668"), 2)

func _draw_actor(at: Vector2, w := 55.0, sitting := false) -> void:
	var hop := moving and not reduced and not sitting
	var stride := sin(step_time * 18.0)
	var frame := 20
	if not moving and not reduced and fmod(clock, 4.2) < 0.15:
		frame = 38
	if not sitting and (moving or facing != Vector2.DOWN):
		if abs(facing.x) > 0.5:
			frame = 40
		elif facing.y < 0:
			frame = 42
		if hop and stride > 0:
			frame = 39 if frame == 20 else frame + 1
	_world(at, 0, not sitting and facing.x < -0.5)
	_tile(frame, Vector2(0, -absf(stride) * 3.0 if hop else 0.0), w)
	_world()

func _part(index: int, center: Vector2, w: float, angle := 0.0, flip := false, tint := Color.WHITE) -> void:
	_world(center, angle, flip)
	var source := Rect2((index % 4) * 96, (index / 4) * 96, 96, 96)
	draw_texture_rect_region(PARTS, Rect2(-Vector2.ONE * w * 0.5, Vector2.ONE * w), source, tint)
	_world()

func _wheel(at: Vector2, w: float, flip: bool, active: bool, phase: float, tint: Color) -> void:
	_tile(34, Vector2.ZERO, w, tint)
	var center := at - Vector2(0, w * 52 / 96)
	var rotations := smoothstep(0, 1, phase) if active and not reduced else 0.0
	var angle := (wheel_angle + rotations * TAU) * (-1 if flip else 1)
	_part(0, center, w, angle, false, tint)
	# 八个座舱各自悬挂，重力方向始终向下。轮轴只改变吊点的位置。
	var first := posmod(-roundi(wheel_angle / (PI / 4)), 8)
	for i in 8:
		var a := angle + i * (PI / 4) * (-1 if flip else 1)
		var seat := center + Vector2(0, w * 31 / 96).rotated(a)
		if active and i == first:
			_draw_actor(seat + Vector2(0, 1), w * 0.29, true)
		_part(1 + i % 4, seat, w, 0, false, tint)

func _swing(at: Vector2, w: float, flip: bool, active: bool, phase: float, tint: Color) -> void:
	var origin := at - Vector2(0, w * 0.5)
	_part(5, origin, w, 0, false, tint)
	var angle := 0.38 * sin(phase * TAU * 2.5) * sin(phase * PI) if active and not reduced else 0.0
	var drop := w * 49 / 96
	var delta := Vector2(0, drop).rotated(angle) - Vector2(0, drop)
	for side in [-1, 1]:
		var top := origin + Vector2(side * w / 6, -w * 0.28)
		var end := top + Vector2(0, drop) + delta
		draw_line(top, end, Color("88543c") * tint, maxf(2, w * 0.042))
		draw_line(top, end, Color("ffdf70") * tint, 1)
	_part(6, origin + delta, w, 0, flip, tint)
	if active:
		_draw_actor(at + delta - Vector2(0, w * 0.27), w * 0.56, true)

func _balloon(at: Vector2, w: float, flip: bool, active: bool, phase: float, tint: Color) -> void:
	_world()
	var basket := at - Vector2(0, w * 0.5)
	var airborne := sin(phase * PI) if active and not reduced else 0.0
	basket += Vector2(10 * sin(phase * TAU) * airborne, -52 * airborne)
	var envelope := basket - Vector2(0, 17 if active else 0)
	for side in [-1, 1]:
		draw_line(envelope + Vector2(side * w * 0.2, w * 0.1),
			basket + Vector2(side * w * 0.15, w * 0.32), Color("865040") * tint, 1.5)
	_part(7, envelope, w, 0, flip, tint)
	if active:
		_draw_actor(basket + Vector2(0, w * 0.35), w * 0.5, true)
	_part(8, basket, w, 0, flip, tint)

func _draw_item(obj: Dictionary, ghost := false) -> void:
	var at: Vector2 = obj.at
	var w: float = obj.w
	var tile: int = obj.tile
	var t := 0.0 if reduced else clock
	var tint := Color.WHITE
	var home: bool = obj.kind == "home"
	var active: bool = home and ride == obj.id
	var phase := (RIDE_TIME - ride_time) / RIDE_TIME
	var flip: bool = obj.get("flipped", false)
	var direction := -1.0 if flip else 1.0
	var wave := sin(phase * TAU * 3) if active and not reduced else 0.0
	var pivot := at
	var tilt := 0.0
	if ghost:
		tint.a = 0.8
	elif home and dragging == obj.id:
		tint.a = 0.25
	elif obj.kind == "friend":
		if not reduced and fmod(clock + tile, 3.8) < 0.14:
			tile += 23
		pivot.y -= maxf(0, sin(t * 2 + tile)) * 1.7
	elif tile in [12, 19]:
		pivot.y -= sin(t * 2) * 2
	if active and not reduced:
		match obj.id:
			"pony": tilt = wave * 0.2
			"apple": tilt = wave * 0.095
			"ball":
				# 抛物线的弹跳高度逐次衰减，结束时回到原位。
				var cycle := fmod(phase * 4.0, 1.0)
				pivot.y -= 4 * cycle * (1 - cycle) * (38 - 6 * floor(phase * 4))
			"boat":
				pivot.y -= wave * 4
				tilt = wave * 0.12
			"car":
				pivot.x += sin(phase * TAU) * 27 * direction
				pivot.y -= absf(sin(phase * TAU * 6)) * 1.8
	_world(pivot, tilt, flip)
	match tile:
		4:
			_tile(32, Vector2.ZERO, w, tint)
			_world(pivot - Vector2(0, w * 55 / 96), -wind_angle * direction, flip)
			_tile(33, Vector2(0, w * 0.5), w, tint)
		7: _wheel(pivot, w, flip, active, phase, tint)
		15: _swing(pivot, w, flip, active, phase, tint)
		18:
			if active:
				_draw_actor(pivot + Vector2(2 * direction, -w * 0.27), w * 0.68, true)
				_part(11, pivot - Vector2(0, w * 0.5), w, 0, flip)
			else:
				_tile(tile, Vector2.ZERO, w, tint)
		19: _balloon(pivot, w, flip, active, phase, tint)
		_: _tile(tile, Vector2.ZERO, w, tint)
	_world()
	if not active:
		return
	match obj.id:
		"pony", "boat", "chair":
			var level := 0.55 if tile == 11 else 0.37
			_draw_actor(pivot + Vector2(0, -w * level).rotated(tilt), w * 0.62, true)
		"apple", "mill":
			if not reduced:
				for i in 6:
					var k := fmod(phase * 2 + i / 6.0, 1.0)
					var alpha := Color(1, 1, 1, sin(k * PI))
					if tile == 8:
						var offset_x := (i % 3 - 1) * 17 + cos(9 * k) * 4
						_part(9, at + Vector2(offset_x, -38 + 54 * k * k), 57, k, false, alpha)
					else:
						var drift := Vector2(direction * (k - 0.5) * 142, i * 9 - 69 + sin(7 * k) * 6)
						_part(10, at + drift, 48, k * 4, false, alpha)

func _draw_tree(obj: Dictionary) -> void:
	var dims := Vector2(obj.w, obj.h)
	var box := Rect2(obj.at - Vector2(obj.w * 0.5, obj.h), dims)
	var alpha := 0.52 if (mode == "walk" and box.has_point(player) and obj.at.y > player.y) else 1.0
	draw_texture_rect_region(TREES, box, Rect2(obj.tile * 96, 0, 96, 96), Color(1, 1, 1, alpha))

func _sign(obj: Dictionary) -> void:
	var at: Vector2 = obj.at
	var tile: int = obj.tile
	var size := 27.0
	# 在物体侧边挂字牌，避免与上面一排的物件或动物头部重合。
	var side := -1 if tile in [0, 2, 4, 8, 14, 16] else 1
	var point := at + Vector2(side * obj.w * 0.37, -obj.w * 0.70)
	if obj.kind == "friend":
		tile -= 1
		point = at + Vector2(-29, -49)
	if obj.kind == "home" and furniture.size() > 7:
		if player.distance_to(at) > 120:
			return
		point = at + Vector2(side * obj.w * 0.28, -obj.w * 0.68)
	if not reduced:
		point.y += sin(clock * 2 + obj.tile) * 1.1
	var box := Rect2(point - Vector2.ONE * size * 0.5, Vector2.ONE * size)
	draw_texture_rect_region(SIGNS, box, Rect2(tile % 8 * 64, tile / 8 * 64, 64, 64))
	labels.append({"box": box.grow(3), "item": obj})
	if obj.kind == "gift" and received.has(obj.id):
		draw_circle(box.end - Vector2(3, 5), 6, Color("238873"))
		draw_polyline(PackedVector2Array([box.end - Vector2(6, 5), box.end - Vector2(4, 3), box.end - Vector2(0, 8)]), Color.WHITE, 1.6)

func _lights(draw_list: Array) -> void:
	if not night:
		return
	draw_rect(visible_area, Color("17245785") if mode == "walk" else Color("17245743"))
	for obj in draw_list:
		var point: Vector2 = obj.at
		if obj.kind == "tree" and obj.tile == 3:
			point -= Vector2(0, obj.h * 0.66)
		elif obj.kind in ["home", "gift"] and obj.tile in [0, 4, 6, 7, 15, 19]:
			point -= Vector2(0, obj.w * 0.5)
		elif obj.kind in ["rabbit", "friend"]:
			point -= Vector2(0, 25)
		else:
			continue
		var span := 126.0 if reduced else 126.0 + 6 * sin(clock * 2 + point.y)
		draw_texture_rect(GLOW, Rect2(point - Vector2.ONE * span / 2, Vector2.ONE * span), false)
		if obj.kind == "tree":
			draw_circle(point, 4.0, Color("ffeb87"))
			draw_circle(point, 2.0, Color("fffcdf"))

func _effects() -> void:
	if mode != "walk":
		return
	if not reduced:
		for i in range(96):
			var p := Vector2((i * 173) % 1200 + 40, (i * 131) % 1080 + 20)
			if not visible_area.has_point(p):
				continue
			p += Vector2(cos(clock * 0.6 + i), sin(clock + i)) * 10
			var ink := Color(1, 0.98, 0.58, maxf(0, sin(clock * 2 + i)))
			if night:
				draw_texture_rect(GLOW, Rect2(p - Vector2(15, 15), Vector2(30, 30)), false)
			draw_circle(p, 1.6, ink)
	if ride != "":
		return
	if bird.distance_to(player) < 162:
		var delta_y := sin(clock * 3) * 3 if not reduced else 0.0
		var point := bird + Vector2(0, delta_y)
		_shadow(bird, 27)
		_tile(25, point, 66)
		_tile(26, point - Vector2(0, 25), 29)

func _draw() -> void:
	if mode == "pond":
		return
	update_view()
	_landscape()
	if mode == "walk" and zone == "home":
		draw_texture_rect(POND_SIGN, PAINTING, false)
	var all := props + furniture + objects
	if mode == "walk" and ride in ["", "mill", "apple", "ball"]:
		all.append({"kind": "rabbit", "at": player, "w": 46})
	var draw_list: Array = []
	for obj in all:
		if visible_area.grow(122).has_point(obj.at):
			draw_list.append(obj)
	draw_list.sort_custom(func(a, b): return a.at.y < b.at.y)
	# 游玩时让设施和乘客显示在相邻的高大建筑之前。
	if ride != "":
		for obj in draw_list:
			if obj.kind == "home" and obj.id == ride:
				draw_list.erase(obj)
				draw_list.append(obj)
				break
	if mode == "design":
		_editing()
	if not path.is_empty() and mode == "walk":
		for j in range(1, path.size(), 3):
			draw_circle(path[j], 2, Color("fffee2b8"))
		draw_arc(path[-1], 8 + sin(clock * 6), 0, TAU, 20, Color("fffce3"), 2)
	for obj in draw_list:
		if obj.kind == "home" and mode == "design":
			continue
		var ground: Vector2 = obj.at - Vector2(0, 3)
		if ride == "car" and obj.get("id") == "car" and obj.kind == "home" and not reduced:
			ground.x += sin((1.0 - ride_time / RIDE_TIME) * TAU) * 27 * (-1 if obj.flipped else 1)
		_shadow(ground, obj.w)
		match obj.kind:
			"tree": _draw_tree(obj)
			"rabbit": _draw_actor(player)
			_: _draw_item(obj)
	_lights(draw_list)
	_effects()
	labels.clear()
	for obj in draw_list:
		if mode == "design" and obj.kind == "home":
			_draw_item(obj)
		elif mode == "walk" and signs and ride.is_empty() and obj.kind in ["home", "gift", "friend"]:
			_sign(obj)
	if dragging != "":
		var ghost := make_item(dragging, cell_at(cursor) - grab, false)
		for item in furniture:
			if item.id == dragging:
				ghost.flipped = item.flipped
				break
		_draw_item(ghost, true)
	if spark_time > 0 and not reduced:
		for i in range(10):
			var p := celebration + Vector2.from_angle(i * TAU / 10) * (0.92 - spark_time) * 61
			p.y -= 24
			_tile(37, p, 12 * spark_time + 6, Color(1, 1, 1, minf(1, spark_time * 2)))
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

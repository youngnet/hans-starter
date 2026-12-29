extends Node2D

# 小画使用独立的 400 像素高画幅。地平线在 180，太阳和倒影的中心关于水面镜像。
const LAKE := preload("res://art/pond-lake.png")
const CLOUD := preload("res://art/pond-cloud.png")
const PIER := preload("res://art/pond-pier.png")
const LOTUS := preload("res://art/pond-lotus.png")
const BANK := preload("res://art/pond-bank.png")
const CANOPY := preload("res://art/pond-canopy.png")
const SPRITES := preload("res://art/sprites.png")
const GLOW := preload("res://art/glow.png")
const SUN := Rect2(576, 288, 96, 96)
const SKY_Y := 112.0
const WATER_Y := 248.0
const DURATION := 1.45

var sun := false
var water := false
var reduced := false
var ripples := 0
var clock := 0.0
var sunrise := 0.0
var wave := DURATION

func sync(state: Dictionary, reduce_motion: bool) -> void:
	reduced = reduce_motion
	sun = state.sun
	water = state.water
	if not sun:
		sunrise = 0
	elif reduced:
		sunrise = 1
	if not water:
		wave = DURATION
	elif ripples != state.ripples:
		wave = 0
	ripples = state.ripples
	queue_redraw()

func advance(dt: float) -> void:
	if reduced and wave >= DURATION:
		return
	if not reduced:
		clock += dt
		if sun:
			sunrise = minf(1, sunrise + dt * 1.1)
	wave = minf(wave + dt, DURATION)
	queue_redraw()

func _image(texture: Texture2D, x: float, y: float, width: float, flip := false) -> void:
	# 负宽度只翻转纹理，左右两侧可共用一份岸边和树冠。
	var height := width * texture.get_height() / texture.get_width()
	draw_texture_rect(texture, Rect2(x, y, -width if flip else width, height), false)

func _sprite(index: int, center: Vector2, size: float, flip := false) -> void:
	var source := Rect2((index % 8) * 96, (index / 8) * 96, 96, 96)
	draw_texture_rect_region(SPRITES, Rect2(center - Vector2.ONE * size / 2,
		Vector2(-size if flip else size, size)), source)

func _sky(cx: float, size: float, rise: float, t: float) -> void:
	var point := Vector2(cx, SKY_Y + (1 - rise) * 22.0)
	if sun:
		var extent := size * 2.34
		_image(GLOW, point.x - extent * 0.5, point.y - extent * 0.5, extent)
		draw_texture_rect_region(SPRITES, Rect2(point - Vector2.ONE * size / 2,
			Vector2.ONE * size), SUN)
	var spread := size * (0.34 + rise * 1.14)
	var cloud_w := size * 1.42
	for side in [-1.0, 1.0]:
		var x: float = cx + side * spread + sin(t * 0.55 + side) * 3
		_image(CLOUD, x - cloud_w / 2, SKY_Y - cloud_w * 0.18 + 4 * side,
			cloud_w, side > 0)
	# 在开阔的天空留下几只飞鸟。
	for i in 3:
		var x := cx + size * 0.96 + i * 13.0 + sin(t * 0.32) * 5
		var y := 68.0 - i * 4 + (i % 2) * 10
		var flap := 2.0 + sin(t * 3 + i) * 1.4
		for side in [-1, 1]:
			draw_line(Vector2(x, y), Vector2(x + side * 4, y - flap), Color("477896"), 1.5)

func _surface(w: float, size: float, rise: float, t: float) -> void:
	var cx := w / 2
	var center := Vector2(cx, WATER_Y)
	var phase := wave / DURATION
	var amplitude := 0.0 if reduced else sin(phase * PI) * (1 - phase)
	var light := Color("fff8bd")
	if sun and water:
		for i in 29:
			var y := 186.0 + i * 3.8
			var length := size * (0.08 + 0.24 * absf(sin(i * 72.0 + t)))
			var x := cx + size * 0.19 * sin(i * 83.7 + t)
			draw_line(Vector2(x - length, y), Vector2(x + length, y),
				Color(light, rise * (0.16 + 0.11 * cos(i + t * 2))), 1.6)
		# 逐条倒序取样，向外传播的波峰使相邻条带产生不同的水平位移。
		var height := size * 0.79
		for i in 48:
			var depth := (i + 0.5) / 48.0 - 0.5
			var dist := absf(depth)
			var front := smoothstep(dist, dist + 0.15, phase * 2.6)
			var dx := sin(i * 0.69 + t * 2.4) * 1.5
			dx += amplitude * front * size * 0.48 * sin(dist * 28.0 - phase * 19.0)
			var at := center + Vector2(dx - size / 2, (depth - 0.011) * height)
			var strip := Rect2(at, Vector2(size, height / 48.0 + 0.16))
			var source := Rect2(SUN.position + Vector2(0, 94 - 2 * i), Vector2(96, 2))
			draw_texture_rect_region(SPRITES, strip, source, Color(1, 1, 0.9, 0.86 * rise))
	if water and wave < DURATION:
		for i in 3:
			var k := phase - i * 0.13
			if k < 0:
				continue
			var radius := size * (0.5 if reduced else (0.08 + 1.05 * sqrt(k)))
			if reduced and i != 0:
				continue
			var ring := PackedVector2Array()
			for j in 49:
				ring.append(center + Vector2.from_angle(TAU * j / 48) * Vector2(radius, radius * 0.33))
			draw_polyline(ring, Color(1, 1, 0.92, maxf(0, 0.94 - k * 1.3)), 1.8)
		if not reduced:
			for i in 9:
				var v := minf(1, phase * 3.0)
				if v >= 1:
					break
				var drop := Vector2((i - 4) * v * 10, -v * (1 - v) * (60 + (i * 53) % 103))
				draw_circle(center + drop, 2 * (1 - v) + 0.7, Color("e0ffff"))
	for i in ceili(w * 0.2):
		var x := fposmod(67.87 * i + t * 2, w)
		var y := 189.0 + fposmod(47.3 * i, 170)
		var shine := maxf(0.0, sin(t * 2.0 + i * 7.21))
		var color := Color(1, 1, 0.85, shine * 0.8)
		draw_line(Vector2(x - 3, y), Vector2(x + 4, y), color, 1.1)
		if i % 4 == 0:
			draw_line(Vector2(x, y - 4), Vector2(x, y + 4), color, 1.1)

func _shore(w: float, t: float) -> void:
	var pier := minf(208, w * 0.47)
	var left := minf(w * 0.33, 180) - pier
	_image(PIER, left, 284 - pier * 0.218, pier)
	var rabbit := clampf(w * 0.16, 42, 74)
	var at := Vector2(left + pier * 0.68, 284 - rabbit * 0.5)
	_sprite(38 if not reduced and fmod(t, 4.2) < 0.15 else 20, at, rabbit)
	var lotus := minf(w * 0.36, 190)
	_image(LOTUS, w - lotus * 1.04, 266 - lotus * 0.16 + sin(t * 1.4) * 1.2, lotus)
	var bird := minf(54, w * 0.16)
	var duck := Vector2(w * 0.79 + sin(t * 0.4) * 6, 219 + sin(t * 1.9) * 1.3)
	draw_line(duck + Vector2(-bird * 0.24, bird * 0.29), duck + Vector2(bird * 0.28, bird * 0.29),
		Color("d8ffeb"), 1.6)
	_sprite(25, duck, bird)
	var bank := minf(348, w * 0.58)
	var top := minf(300, w * 0.41)
	for side in [false, true]:
		_image(BANK, w - bank if side else 0, 400 - bank * 0.59, bank, side)
		_image(CANOPY, w - top if side else 0, -4, top, side)

func _draw() -> void:
	var view := get_viewport_rect().size
	var scale_factor := maxf(0.01, view.y / 400)
	var w := view.x / scale_factor
	var t := 0.0 if reduced else clock
	var size := minf(100, w * 0.39)
	var rise := smoothstep(0, 1, sunrise)
	var width := maxf(w, clampf(w * 1.97, 825, 1120))
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE * scale_factor)
	draw_texture_rect(LAKE, Rect2((w - width) / 2, 0, width, 400), false)
	_sky(w / 2, size, rise, t)
	_surface(w, size, rise, t)
	_shore(w, t)

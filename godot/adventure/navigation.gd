extends RefCounted

# 每格 8 个世界像素。海岸、桥、栅栏、树干和摊位由底图的通行层给出。
const MASK := preload("res://art/paths.png")
const STEP := 8
var grid := AStarGrid2D.new()
var home_cells: Array[Vector2i] = []

func _init() -> void:
	var paths := MASK.get_image()
	grid.region = Rect2i(Vector2i.ZERO, paths.get_size())
	grid.cell_size = Vector2(STEP, STEP)
	grid.offset = grid.cell_size / 2.0
	grid.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	grid.update()
	for y in paths.get_height():
		for x in paths.get_width():
			if paths.get_pixel(x, y).r < 0.5:
				grid.set_point_solid(Vector2i(x, y))

func rebuild(furniture: Array) -> void:
	for cell in home_cells:
		grid.set_point_solid(cell, false)
	home_cells.clear()
	# 只挡住落脚处。即使铺满 30 格，行与列之间仍留出通往大门的路。
	for item in furniture:
		var half_width: float = item.w * 0.33
		var top_left: Vector2 = item.at - Vector2(half_width, item.w * 0.38)
		# 落点正好位于导航格中心。保留底部这一行，避免两格建筑封住南门。
		var bottom_right: Vector2 = item.at + Vector2(half_width, -5)
		for y in range(ceili((top_left.y - 4) / STEP), floori((bottom_right.y - 4) / STEP) + 1):
			for x in range(ceili((top_left.x - 4) / STEP), floori((bottom_right.x - 4) / STEP) + 1):
				var cell := Vector2i(x, y)
				if not grid.is_point_solid(cell):
					grid.set_point_solid(cell, true)
					home_cells.append(cell)

func can_stand(at: Vector2) -> bool:
	var cell := Vector2i((at / STEP).floor())
	return grid.region.has_point(cell) and not grid.is_point_solid(cell)

func nearest(at: Vector2, radius := 12) -> Vector2i:
	var origin := Vector2i((at / STEP).floor())
	var best := Vector2i(-1, -1)
	var distance := INF
	for r in range(radius + 1):
		for x in range(-r, r + 1):
			for y in range(-r, r + 1):
				if abs(x) != r and abs(y) != r:
					continue
				var cell := origin + Vector2i(x, y)
				if not grid.region.has_point(cell) or grid.is_point_solid(cell):
					continue
				var score := grid.get_point_position(cell).distance_squared_to(at)
				if score < distance:
					best = cell
					distance = score
		if best.x >= 0:
			break
	return best

func safe_position(at: Vector2) -> Vector2:
	if can_stand(at):
		return at
	var cell := nearest(at)
	return grid.get_point_position(cell) if cell.x >= 0 else Vector2(636, 396)

func route(start: Vector2, finish: Vector2) -> PackedVector2Array:
	var a := nearest(start)
	var b := nearest(finish)
	if a.x < 0 or b.x < 0:
		return PackedVector2Array()
	var result := grid.get_point_path(a, b)
	if result.size() > 1:
		result.remove_at(0)
	return result

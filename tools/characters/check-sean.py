"""Check both exported Sean character rigs in a clean background Blender session."""
from pathlib import Path
import bpy

models = Path(__file__).resolve().parents[2] / "apps/web/public/models"
for name in ("sean96", "sean96-lite"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(models / (name + ".glb")))
    objects = bpy.context.scene.objects
    body = objects["char1"]
    assert body.find_armature() is not None
    triangles = 0
    for part in ("char1", "Eyelids", "Sandy_fringe"):
        data = objects[part].data
        data.calc_loop_triangles()
        triangles += len(data.loop_triangles)
    for part, control in (("char1", "Smile"), ("char1", "Focus"), ("Eyelids", "Blink")):
        keys = objects[part].data.shape_keys.key_blocks
        travel = max((v.co - b.co).length for v, b in zip(keys[control].data, keys["Basis"].data))
        assert 0.001 < travel < 0.05, (name, control, travel)
        print(name, control, round(travel * 1000, 2), "mm")
    print(name, triangles, "triangles")

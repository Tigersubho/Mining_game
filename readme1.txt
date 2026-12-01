STEP-BY-STEP: MAKE A SIMPLE 3D BOAT WITH PYTHON
================================================

This guide uses Blender's built-in Python API (bpy) to create a simple
low-poly motorboat, save the Blender project, and export the model as a GLB.
You do not need to install Python packages separately; bpy is included with
Blender.

1. Install Blender
   Download and install Blender from https://www.blender.org/download/.

2. Create a Python script
   Open a text editor, paste the complete script from Step 5, and save it as
   make_boat.py.

3. Choose how to run it
   Option A - in Blender:
     a. Open Blender and switch to the Scripting workspace.
     b. Click Open in the Text Editor and select make_boat.py.
     c. Click Run Script.

   Option B - from Windows PowerShell:
     Run Blender's executable in background mode. Replace the example path
     with the location where Blender is installed:

     & "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" `
       --background --python "C:\path\to\make_boat.py"

   The script saves boat.blend and boat.glb in the current working folder.

4. Inspect the result
   Open boat.blend in Blender. Use the middle mouse button to orbit the view
   and the scroll wheel to zoom. The boat has a pointed hull, deck, cabin,
   windows, and a mast.

5. Python script
   Save the following code as make_boat.py:

   import bpy
   import math
   from mathutils import Vector

   # Start with an empty scene.
   bpy.ops.object.select_all(action="SELECT")
   bpy.ops.object.delete(use_global=False)

   def material(name, color, roughness=0.65):
       mat = bpy.data.materials.new(name=name)
       mat.diffuse_color = (*color, 1.0)
       mat.roughness = roughness
       return mat

   hull_mat = material("Deep blue hull", (0.035, 0.16, 0.28))
   deck_mat = material("Warm wooden deck", (0.55, 0.31, 0.13))
   cabin_mat = material("White cabin", (0.82, 0.84, 0.80))
   glass_mat = material("Blue windows", (0.08, 0.45, 0.68), 0.28)
   mast_mat = material("Dark metal", (0.12, 0.14, 0.16))

   def make_box(name, location, scale, mat):
       bpy.ops.mesh.primitive_cube_add(size=1, location=location)
       obj = bpy.context.object
       obj.name = name
       obj.dimensions = scale
       bpy.ops.object.transform_apply(
           location=False, rotation=False, scale=True)
       obj.data.materials.append(mat)
       bevel = obj.modifiers.new("Soft edges", "BEVEL")
       bevel.width = 0.06
       bevel.segments = 2
       obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
       return obj

   # Build a faceted hull from cross-sections. The bow is at positive X.
   # Each cross-section contains top-left, top-right, bottom-right,
   # and bottom-left vertices.
   sections = [
       (-3.0, 0.00, 0.15),
       (-2.0, 0.85, 0.72),
       ( 0.0, 1.00, 0.82),
       ( 2.0, 0.76, 0.64),
       ( 3.0, 0.00, 0.18),
   ]
   vertices = []
   for x, half_width, bottom_width in sections:
       vertices.extend([
           (x, -half_width,  0.00),
           (x,  half_width,  0.00),
           (x,  bottom_width, -0.75),
           (x, -bottom_width, -0.75),
       ])

   faces = [(0, 1, 2, 3)]
   for i in range(len(sections) - 1):
       a = i * 4
       b = (i + 1) * 4
       faces.extend([
           (a, b, b + 1, a + 1),  # bow-facing side
           (a + 1, b + 1, b + 2, a + 2),
           (a + 2, b + 2, b + 3, a + 3),
           (a + 3, b + 3, b, a),
       ])
   last = (len(sections) - 1) * 4
   faces.append((last, last + 3, last + 2, last + 1))

   mesh = bpy.data.meshes.new("Boat hull mesh")
   mesh.from_pydata(vertices, [], faces)
   mesh.materials.append(hull_mat)
   hull = bpy.data.objects.new("Boat hull", mesh)
   bpy.context.collection.objects.link(hull)

   # Deck and cabin are positioned above the hull.
   make_box("Deck", (-0.15, 0, 0.08), (4.4, 1.55, 0.16), deck_mat)
   make_box("Cabin", (-0.65, 0, 0.78), (1.45, 1.05, 1.25), cabin_mat)

   # Windows sit on both sides of the cabin.
   for side in (-1, 1):
       make_box(
           "Cabin window",
           (-0.55, side * 0.535, 0.92),
           (0.72, 0.035, 0.48),
           glass_mat,
       )

   # Add a mast and a short crossbar.
   make_box("Mast", (-0.45, 0, 1.65), (0.08, 0.08, 1.15), mast_mat)
   make_box("Mast crossbar", (-0.45, 0, 1.85), (0.65, 0.06, 0.06), mast_mat)

   # Set a useful camera and lighting for the saved project.
   bpy.ops.object.camera_add(
       location=(7.5, -9.0, 6.5),
       rotation=(math.radians(62), 0, math.radians(39)),
   )
   camera = bpy.context.object
   direction = Vector((0, 0, 0.2)) - camera.location
   camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
   camera.data.lens = 52
   bpy.context.scene.camera = camera

   bpy.ops.object.light_add(type="AREA", location=(1, -4, 7))
   light = bpy.context.object
   light.name = "Large softbox"
   light.data.energy = 850
   light.data.shape = "DISK"
   light.data.size = 6
   light.rotation_euler = (
       Vector((0, 0, 0)) - light.location
   ).to_track_quat("-Z", "Y").to_euler()

   scene = bpy.context.scene
   scene.render.engine = "BLENDER_EEVEE_NEXT"
   scene.render.resolution_x = 1000
   scene.render.resolution_y = 700
   scene.render.resolution_percentage = 100
   scene.world.color = (0.12, 0.12, 0.12)

   # Save the editable Blender file and export the boat mesh as a GLB.
   bpy.ops.wm.save_as_mainfile(filepath="boat.blend")
   bpy.ops.object.select_all(action="DESELECT")
   for obj in bpy.context.scene.objects:
       if obj.type == "MESH":
           obj.select_set(True)
   bpy.context.view_layer.objects.active = hull
   bpy.ops.export_scene.gltf(
       filepath="boat.glb",
       export_format="GLB",
       use_selection=True,
   )

6. Customize the boat
   - Change the hull material color in the hull_mat line.
   - Change the section coordinates to make the hull longer, wider, or deeper.
   - Add more boxes or other Blender primitives for seats, a steering wheel,
     railings, or a motor.
   - Run the script again to regenerate boat.blend and boat.glb.

Notes
-----
- This is a simple stylized model, not a production-ready or seaworthy design.
- If Blender reports that the GLB export operator is unavailable, enable the
  glTF 2.0 import/export add-on in Blender Preferences and run the script again.

# materials/

Shared `.tres` materials (road, kerb, facades, skin, fabric, timber, steel).

Materials are created in code today (`StandardMaterial3D` built at runtime), which
keeps the prototype self-contained. Anything used by more than one scene should
move here as a resource so a colour or roughness change happens in one place.

"""Print the pieces in every Surf master layout as JSON. Reads masters.py only; Blender is not needed.

python3 -B scripts/surf_furniture.py <folder holding masters.py>
"""
import json
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import masters  # noqa: E402

print(json.dumps({key: [piece[0] for piece in masters.get(key)[0].furniture] for key in masters.MASTERS}))

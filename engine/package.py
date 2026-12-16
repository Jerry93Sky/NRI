"""Package the Windows viewer with the original NRI resources. Run from engine/."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument("destination", type=Path)
args = parser.parse_args()
out = args.destination.resolve()
out.mkdir(parents=True, exist_ok=False)
repo = Path(__file__).resolve().parents[1]
metadata = json.loads(subprocess.check_output([
    "cargo","metadata","--format-version","1","--locked","--offline",
    "--filter-platform","x86_64-pc-windows-msvc"
]))
shutil.copy2(Path(metadata["target_directory"])/"release/everdoor.exe", out)
shutil.copy2("README.md",out)
notices = out/"licenses"
notices.mkdir()
rows = []
for crate in metadata["packages"]:
    if not crate["source"]:
        continue
    name = crate["name"] + "-" + crate["version"]
    rows.append(name + "   " + str(crate["license"]) + "   https://crates.io/crates/" + crate["name"] + "/" + crate["version"])
    for f in Path(crate["manifest_path"]).parent.iterdir():
        if f.is_file() and f.name.lower().startswith(("license","licence","copying","notice","copyright")):
            shutil.copyfile(f, notices/(name+"-"+f.name))
(out/"Dependencies.txt").write_text("\n".join(sorted(rows)),encoding="utf-8")
shutil.copy2(repo/"THIRD_PARTY_NOTICES.md", out)
def asset(path):
    dest = out/"data"/path.relative_to(repo)
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(path,dest)
for f in (repo/"prototypes/alder-ford/inn").iterdir():
    if f.suffix in {".png",".bin"}:
        asset(f)
for name in ["Cottage","Townhouse","Workshop","Modules"]:
    asset(repo/"docs/design/alder-houses"/(name+".glb"))
for name in ["Baker","Merchant","Orchard","Cask","Sack"]:
    path = repo/"apps/web/public/ford"/(name+".glb")
    asset(path)
    buf = path.read_bytes()
    doc = json.loads(buf[20:20+int.from_bytes(buf[12:16],"little")])
    for tex in doc.get("images",[]):
        if "uri" in tex:
            assert tex["uri"].endswith(".png")
            asset(path.with_name(tex["uri"]))
for filename in ["ford-stone-oak.png", "riparian.png", "grass_ground-Diffuse.jpg",
                 "rough_linen-Diffuse.jpg", "rough_linen-nor_gl.jpg", "bark_brown_02-Diffuse.jpg",
                 "grass-Diffuse.jpg", "grass_ground-nor_gl.jpg", "fine_grained_wood-Diffuse.jpg"]:
    asset(repo/"prototypes/alder-ford/materials"/filename)
for name in ["woman", "man"]:
    asset(repo/"docs/art/character-reference/r93/models"/(name+".glb"))
shutil.copyfile(repo/"docs/art/character-reference/r93/README.md", notices/"HumanFigures.md")
shutil.copyfile(repo/"prototypes/alder-ford/materials/README.md", notices/"AlderFord.md")
print(out)

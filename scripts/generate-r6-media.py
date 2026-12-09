"""Render EVERDOOR's original map tiles and paired sprites with Pillow."""

import argparse
import hashlib
import json
import math
import random
import uuid
from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 192
SCALE = 2
PAPER = (0, 0, 0, 0)
SETS = {
    "FOREST": [
        ("forest-loam", "Forest loam", "Лесная подстилка", "moss", "#434731"),
        ("broad-oak", "Broad oak", "Кряжистый дуб", "oak", "#5a713a", (100, 92, 116)),
        ("scots-pine", "Scots pine", "Сосна", "pine", "#426557", (76, 76, 124)),
        ("fern-clump", "Fern clump", "Куртина папоротника", "fern", "#688247", (46, 44, 21)),
        ("moss-stump", "Moss-covered stump", "Замшелый пень", "stump", "#776448", (44, 42, 27)),
        ("woodland-boulders", "Woodland boulders", "Лесные валуны", "boulders", "#77796c", (65, 53, 38)),
    ],
    "ROADS_WATER": [
        ("cart-road", "Packed cart road", "Укатанная дорога", "earth", "#8d6a48"),
        ("shallow-stream", "Shallow stream", "Неглубокий ручей", "water", "#426a69"),
        ("river-shingle", "River shingle", "Речная галька", "gravel", "#806d58"),
        ("timber-footbridge", "Timber footbridge", "Деревянный мостик", "bridge", "#856242", (110, 53, 28)),
        ("river-reeds", "Riverbank reeds", "Прибрежный камыш", "reeds", "#859354", (40, 35, 40)),
        ("road-milestone", "Road milestone", "Дорожный столб", "marker", "#9d927d", (30, 25, 50)),
    ],
    "VILLAGE": [
        ("village-cobbles", "Village cobbles", "Деревенская брусчатка", "cobbles", "#887e67"),
        ("limewashed-cottage", "Limewashed cottage", "Беленый дом", "house", "#b1a078", (128, 104, 120)),
        ("red-tiled-cottage", "Red-tiled cottage", "Дом с красной черепицей", "house", "#ad8465", (132, 112, 121)),
        ("slate-gable", "Slate gable roof", "Двускатная сланцевая крыша", "roof", "#596469", (132, 115, 39)),
        ("oak-fence", "Split oak fence", "Дубовая ограда", "fence", "#856f51", (92, 22, 38)),
        ("stone-well", "Stone well", "Каменный колодец", "well", "#9a9077", (61, 58, 60)),
    ],
    "INTERIORS": [
        ("tavern-floorboards", "Weathered floorboards", "Потёртые половицы", "planks", "#785637"),
        ("woven-runner", "Woven runner", "Тканая дорожка", "cloth", "#874e43"),
        ("tavern-table", "Tavern table", "Стол таверны", "table", "#906744", (73, 43, 42)),
        ("oak-bench", "Oak bench", "Дубовая скамья", "bench", "#a07b51", (63, 24, 27)),
        ("cask-stack", "Ale casks", "Бочки с элем", "casks", "#976943", (51, 43, 46)),
        ("linen-bed", "Linen bed", "Кровать с льняным покрывалом", "bed", "#aaa17e", (70, 43, 37)),
        ("stone-hearth", "Stone hearth", "Каменный очаг", "hearth", "#8d8572", (60, 42, 52)),
        ("brass-lantern", "Brass lantern", "Латунный фонарь", "lantern", "#a47d46", (23, 23, 34)),
    ],
    "DUNGEON": [
        ("basalt-flags", "Basalt flagstones", "Базальтовые плиты", "flags", "#555653"),
        ("dungeon-wall", "Dungeon masonry", "Каменная кладка", "wall", "#75796d", (91, 24, 62)),
        ("iron-oak-door", "Iron-banded oak door", "Дубовая дверь с оковкой", "door", "#795838", (50, 16, 68)),
        ("dungeon-steps", "Dungeon steps", "Ступени подземелья", "steps", "#7c7b66", (63, 55, 39)),
        ("iron-chest", "Iron-bound chest", "Окованный сундук", "chest", "#84633d", (44, 32, 32)),
        ("barred-window", "Barred stone window", "Каменное окно с решёткой", "window", "#79796f", (55, 18, 54)),
        ("chain-lantern", "Chain lantern", "Фонарь на цепи", "lantern", "#797665", (25, 25, 53)),
    ],
}


def rgb(value):
    return tuple(bytes.fromhex(value.lstrip("#")))


def tone(c, delta=0, alpha=255):
    return (*tuple(max(0, min(255, n + delta)) for n in c[:3]), alpha)


def surface(style, c, seed):
    rng = random.Random(seed)
    img = Image.new("RGB", (SIZE, SIZE))
    frequency = 2 * math.pi / SIZE
    for y in range(SIZE):
        for x in range(SIZE):
            grain = rng.gauss(0, 5) + 4 * math.sin(x * 3 * frequency + math.sin(y * frequency))
            grain += 5 * math.sin(y * 2 * frequency - x * frequency)
            img.putpixel((x, y), tone(c, int(grain))[:3])
    d = ImageDraw.Draw(img)
    if style in {"planks", "flags", "cobbles"}:
        width, height = {"planks": (96, 24), "flags": (64, 48), "cobbles": (32, 24)}[style]
        for row, y in enumerate(range(0, SIZE, height)):
            for x in range(-(row % 2) * (width // 2), SIZE, width):
                box = (x + 1, y + 1, x + width - 2, y + height - 2)
                d.rounded_rectangle(box, radius=3 if style != "planks" else 0, outline=tone(c, -31)[:3])
                d.line([(x + 4, y + 3), (x + width - 5, y + 3)], fill=tone(c, 17)[:3])
                for _ in range(10):
                    left, top = x + rng.randrange(5, width - 6), y + rng.randrange(5, height - 4)
                    d.line([(left, top), (left + rng.randrange(3, max(4, width // 3)), top)], fill=tone(c, rng.randrange(-18, 13))[:3])
    else:
        for i in range(140 if style == "water" else 410):
            x, y = rng.randrange(SIZE), rng.randrange(SIZE)
            length = rng.randrange(3, 25 if style == "water" else 8)
            offset = 0 if style in {"water", "cloth"} else rng.randrange(-4, 5)
            shade = rng.randrange(-19, 30)
            for dx in (-SIZE, 0, SIZE):
                for dy in (-SIZE, 0, SIZE):
                    px, py = x + dx, y + dy
                    if style == "gravel":
                        d.ellipse((px, py, px + length, py + length // 2), fill=tone(c, shade)[:3], outline=tone(c, shade - 13)[:3])
                    else:
                        d.line([(px, py), (px + length, py + offset)], fill=tone(c, shade)[:3])
        if style == "cloth":
            for y in range(0, SIZE, 24):
                d.line((0, y, SIZE, y), fill=tone(c, 39)[:3], width=2)
                for x in range(0, SIZE, 24):
                    d.polygon([(x, y+12), (x+12, y+5), (x+24, y+12), (x+12, y+19)], outline=tone(c, 31)[:3])
    return img


class Sprite:
    def __init__(self, iso, seed):
        self.iso = iso
        self.rng = random.Random(seed)
        self.image = Image.new("RGBA", (SIZE * SCALE, SIZE * SCALE), PAPER)
        self.draw = ImageDraw.Draw(self.image, "RGBA")

    def p(self, x, y, z):
        return ((SIZE / 2 + (.84 * (x - y) if self.iso else x)) * SCALE,
                (SIZE * .63 + ((x + y) * .42 - z if self.iso else y)) * SCALE)

    def polygon(self, coords, c, outline=None):
        self.draw.polygon([self.p(*point) for point in coords], fill=c, outline=outline)

    def line(self, coords, c, width=1):
        self.draw.line([self.p(*point) for point in coords], fill=c, width=width * SCALE)

    def disk(self, x, y, z, radius, c, vertical=1):
        px, py = self.p(x, y, z)
        dx, dy = radius * SCALE, radius * SCALE * vertical
        self.draw.ellipse((px-dx, py-dy, px+dx, py+dy), fill=c)

    def block(self, x, y, w, d, h, c, z=0):
        a,b,e,f = (x,y,z+h),(x+w,y,z+h),(x+w,y+d,z+h),(x,y+d,z+h)
        if self.iso and h:
            self.polygon([f,e,(x+w,y+d,z),(x,y+d,z)], tone(c,-24), tone(c,-46))
            self.polygon([b,e,(x+w,y+d,z),(x+w,y,z)], tone(c,-43), tone(c,-54))
        self.polygon([a,b,e,f], tone(c,11), tone(c,-24))
        for _ in range(max(2, int(w*d/95))):
            tx, ty = x+self.rng.random()*w, y+self.rng.random()*d
            self.line([(tx,ty,z+h),(min(x+w,tx+3+self.rng.random()*5),ty,z+h)], tone(c,self.rng.randrange(-17,21)))

    def barrel(self, x, y, radius, height, c):
        for z in range(height + 1):
            if self.iso or z == height:
                self.disk(x,y,z,radius - abs(z - height / 2) * .1,
                          tone(c,-35 if z in (4,height-5) else z//5), .55 if self.iso else 1)
        self.disk(x,y,height,radius*.78,tone(c,20),.55 if self.iso else 1)
        self.line([(x-radius*.6,y,height),(x+radius*.6,y,height)],tone(c,-20))


def sprite(style, c, iso, seed):
    s = Sprite(iso, seed)
    shadow = {"house":37, "roof":37, "oak":32, "pine":28, "bridge":32, "lantern":10, "marker":12,
              "stump":15, "reeds":15, "bench":21, "table":25, "door":22, "window":22}.get(style,23)
    s.disk(3,3,0,shadow,(29,23,16,85),.48 if iso else .73)
    b = s.block
    wood, stone, iron = rgb("#79573e"), rgb("#8f8775"), rgb("#433f37")
    if style in {"oak","pine","fern","reeds","stump"}:
        if style == "stump":
            s.barrel(0,0,15,12,wood)
            for r in (4,8,11):
                x,y = s.p(0,0,12)
                s.draw.ellipse((x-r*SCALE,y-r*SCALE*.55,x+r*SCALE,y+r*SCALE*.55),outline=tone(c,-25),width=SCALE)
            s.disk(-8,2,11,5,tone(rgb("#77864e")), .55 if iso else 1)
        else:
            if style in {"oak","pine"}:
                b(-4,-5,9,10,57 if style=="oak" else 69,wood)
                crowns = [(-13,10,43,18),(14,8,51,21),(-11,-9,58,18),(5,-1,65,21)] if style=="oak" else [(0,0,z,r) for z,r in [(27,27),(43,23),(59,16),(74,9)]]
                for x,y,z,r in crowns:
                    s.disk(x,y,z,r,tone(c,-18),.75 if iso else 1)
                    for _ in range(r*3):
                        angle=s.rng.random()*math.tau
                        spread=math.sqrt(s.rng.random())*r*.92
                        s.disk(x+math.cos(angle)*spread,y+math.sin(angle)*spread,z+s.rng.randrange(-1,4),s.rng.randrange(2,6),
                               tone(c,s.rng.randrange(-22,26)),.72 if iso else 1)
            else:
                for i in range(13):
                    angle = i * math.tau/13
                    r = s.rng.randrange(10,25)
                    end = (math.cos(angle)*r, math.sin(angle)*r, s.rng.randrange(7,31))
                    s.line([(0,0,0),end],tone(c,-24),2)
                    for k in range(3,10):
                        f=k/10
                        s.disk(end[0]*f,end[1]*f,end[2]*f,1+(k%4),tone(c,s.rng.randrange(-24,38)),.65 if iso else 1)
    elif style == "boulders":
        for x,y,w,d,h in [(-18,-10,28,21,17),(5,-6,16,22,12),(-19,14,16,11,7)]:
            s.polygon([(x,y+3,h),(x+w*.61,y,h+4),(x+w,y+d*.4,h),(x+w*.77,y+d,h-5),(x+4,y+d*.8,h-7)],
                      tone(c,h-5),tone(c,-33))
            s.line([(x+3,y+5,h),(x+w*.65,y+3,h+4),(x+w*.83,y+d*.44,h)],tone(c,28),2)
    elif style in {"house","roof"}:
        wall=49 if style=="house" else 0
        if wall:
            b(-34,-26,68,52,wall,c)
            b(-1,23,15,4,26,wood)
            for x in (-27,19):
                b(x,24,11,4,15,iron,25)
                s.line([(x+5,28,25),(x+5,28,40)],tone(c,22))
        roof=c if style=="roof" else rgb("#77564a" if c[1]>145 else "#944c38")
        for a,bottom,color in [(-30,0,tone(roof,12)),(0,30,tone(roof,-12))]:
            s.polygon([(-39,a,wall+(22 if a==0 else 0)),(39,a,wall+(22 if a==0 else 0)),
                       (39,bottom,wall+(22 if bottom==0 else 0)),(-39,bottom,wall+(22 if bottom==0 else 0))],color,tone(roof,-39))
        for y in range(-27,29,5):
            z=wall+22*(1-abs(y)/30)
            s.line([(-38,y,z),(38,y,z)],tone(roof,-24))
            for x in range(-34,37,8):
                s.line([(x+(y%3),y,z),(x+(y%3),y+3,z-1)],tone(roof,18))
        if wall:b(17,-16,10,10,20,stone,wall+13)
    elif style in {"bridge","fence"}:
        for y in (-10,7):
            b(-35,y,70,4,9,c)
        if style=="bridge":
            for x in range(-34,33,6):
                b(x,-10,5,21,3,c,10)
        for x in (-31,-10,12,31):
            for y in (-11,10):
                if style=="bridge" or y==10:b(x,y,5,5,18,c)
    elif style in {"well","casks","marker"}:
        if style=="well":
            s.barrel(0,0,23,14,c)
            s.disk(0,0,15,14,tone(rgb("#465758")),.55 if iso else 1)
            b(-18,-14,4,4,35,wood);b(15,-14,4,4,35,wood);b(-19,-16,39,7,5,wood,35)
        elif style=="casks":
            for x,y,h in [(-11,-5,21),(11,-1,18),(0,11,20)]:s.barrel(x,y,13,h,c)
        else:
            b(-12,-9,24,18,5,stone);b(-7,-6,14,12,31,c,5)
            s.line([(-4,6,26),(4,6,26)],tone(c,-38),2)
    elif style in {"table","bench","bed","chest"}:
        w,d,h={"table":(52,32,21),"bench":(53,15,13),"bed":(48,27,13),"chest":(34,24,16)}[style]
        for x in (-w/2,w/2-4):
            for y in (-d/2,d/2-4):b(x,y,4,4,h,wood)
        b(-w/2,-d/2,w,d,7 if style=="chest" else 4,c,h)
        if style=="bed":
            b(-w/2,-d/2,12,d,12,wood,h+3)
            b(-w/2+12,-d/2+2,10,d-4,5,rgb("#ddd0aa"),h+4)
            b(0,-d/2+1,w/2-1,d-2,5,rgb("#6d7861"),h+4)
        if style=="chest":
            for x in (-w/2+4,w/2-7):b(x,-d/2,3,d,1,iron,h+7)
            b(-3, d/2-2,6,3,7,rgb("#baa366"),h+2)
        if style=="table":
            for x,y in [(-13,-7),(12,6)]:
                s.disk(x,y,h+5,5,tone(rgb("#c0ab82")),.56 if iso else 1)
    elif style in {"hearth","lantern"}:
        if style=="hearth":
            b(-25,-14,50,28,5,stone)
            b(-22,-13,44,5,35,stone)
            for x in (-22,17):b(x,-13,5,26,29,stone)
            s.disk(0,1,9,10,(213,113,60,220),.53 if iso else 1);s.disk(1,1,13,5,(248,181,70,245),.65 if iso else 1)
        else:
            b(-7,-7,14,14,3,iron)
            s.disk(0,0,9,7,(236,162,71,232),.70 if iso else 1)
            for x in (-7,6):
                for y in (-7,6):b(x,y,2,2,15,c)
            b(-8,-8,16,16,4,iron,15)
            s.line([(-3,0,20),(0,0,24),(3,0,20)],tone(c,36),2)
    elif style=="steps":
        for i in range(7):b(-21,-20+i*6,42,6,4+i*3,c)
    elif style in {"door","window","wall"}:
        for x in (-27,23):b(x,-6,5,12,37,stone)
        b(-24,-6,48,12,5,stone,35)
        if style=="wall":
            b(-23,-5,46,10,35,c)
            for z in (6,14,23,31):s.line([(-23,5,z),(23,5,z)],tone(c,-25))
        if style=="door":
            b(-21,-4,42,8,34,c)
            for z in (10,28):s.line([(-20,4,z),(20,4,z)],tone(iron,2),3)
            s.disk(10,4,17,3,tone(rgb("#c9a873")),.78)
        if style=="window":
            b(-24,-6,48,12,5,stone,9)
            for x in (-14,-7,0,7,14):b(x,-1,2,3,23,iron,13)
            b(-18,-1,36,3,3,iron,23)
    width = SIZE * SCALE
    anchor_x, anchor_y = width * .5, width * .63
    left, top, right, bottom = s.image.getchannel('A').point(lambda alpha: 255 if alpha > 26 else 0).getbbox()
    fit = min(width * .46 / max(anchor_x-left, right-anchor_x),
              width * .59 / max(1,anchor_y-top), width * .32 / max(1,bottom-anchor_y))
    expanded = s.image.transform((width,width), Image.Transform.AFFINE,
        (1/fit,0,anchor_x*(1-1/fit),0,1/fit,anchor_y*(1-1/fit)), Image.Resampling.BICUBIC)
    return expanded.resize((SIZE,SIZE), Image.Resampling.LANCZOS)


def generate(output):
    output.mkdir(parents=True, exist_ok=True)
    records = []
    for category, entries in SETS.items():
        for key, name, name_ru, style, color, *dimensions in entries:
            c = rgb(color)
            seed = int(hashlib.sha256(key.encode()).hexdigest()[:8], 16)
            files = {}
            views = [("top", surface(style,c,seed))] if not dimensions else [(kind, sprite(style,c,iso,seed)) for kind,iso in (("top",False),("dimetric",True))]
            for kind, image in views:
                name_of_file = key+"."+kind+".webp"
                path = output/name_of_file
                image.save(path, "WEBP", quality=86, method=6, exact=True)
                files[kind] = {"file":name_of_file, "sha256":hashlib.sha256(path.read_bytes()).hexdigest()}
            w,d,h = dimensions[0] if dimensions else (120,120,0)
            records.append({
                "id":str(uuid.uuid5(uuid.NAMESPACE_URL, "everdoor:r6:media:"+key)), "version":1,
                "name":name, "nameRu":name_ru, "category":category, "tags":[style, category.lower().replace("_"," ")],
                "kind":"PROP" if dimensions else "MATERIAL", "rights":"OWNED", "width":w, "depth":d, "elevation":h,
                **({"anchorX":.5,"anchorY":.63} if dimensions else {}), "files":files,
            })
    (output/"index.json").write_text(json.dumps(records, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,required=True)
    generate(parser.parse_args().out)

"""把思源黑体套件的字片裡「站上用得到的字」合成一個可變字重的 woff2。

python merge_slices.py <files 目錄> <輸出.woff2>   （碼位陣列 JSON 從 stdin 進來；由 scripts/font-site-subset.ts 呼叫）

每一片都是同一套字切出來的（同一條 wght 軸），所以先各自只留要的字，再把字形、字重變化、字寬接在一起。
Latin 那一片當底：連字與字距（GSUB／GPOS）用它的；全形標點的 `halt`（瀏覽器靠它把行尾的「」、，收成半格，
`text-spacing-trim`）從各片收齊再補進去，少了它斷行會跟原本不一樣。
"""
import glob
import json
import os
import sys
from io import BytesIO

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.otlLib.builder import buildLookup, buildSinglePos
from fontTools.ttLib.tables._c_m_a_p import cmap_format_4, cmap_format_12
from fontTools.varLib.hvar import add_HVAR

files_dir, out = sys.argv[1], sys.argv[2]
want = set(json.load(sys.stdin))
paths = sorted(glob.glob(os.path.join(files_dir, "*.woff2")), key=lambda p: ("-sc-latin-wght" not in p, p))



def halt_values(font):
    """這一片的 `halt`：字形名 → 位移。"""
    if "GPOS" not in font:
        return {}
    gpos = font["GPOS"].table
    found = {}
    for record in gpos.FeatureList.FeatureRecord if gpos.FeatureList else []:
        if record.FeatureTag != "halt":
            continue
        for index in record.Feature.LookupListIndex:
            for st in gpos.LookupList.Lookup[index].SubTable:
                st = getattr(st, "ExtSubTable", st)
                for n, name in enumerate(st.Coverage.glyphs):
                    found[name] = st.Value if st.Format == 1 else st.Value[n]
    return found


base = None
halt = {}
cmap = {}
order = []
for i, path in enumerate(paths):
    font = TTFont(path, recalcTimestamp=False)
    take = (want - cmap.keys()) & font.getBestCmap().keys()
    if not take:
        continue
    options = subset.Options()
    options.notdef_outline = True
    options.recalc_timestamp = False
    options.name_IDs = ["*"]
    options.layout_features += ["halt"]
    options.drop_tables += ["HVAR", "VVAR"]
    sub = subset.Subsetter(options)
    sub.populate(unicodes=take)
    sub.subset(font)
    # 每一片的字形名都從 glyph00001 起跳，合在一起會撞名：存一次、用不撞的名字重開。
    buf = BytesIO()
    font.flavor = None
    font.save(buf)
    buf.seek(0)
    font = TTFont(buf, recalcTimestamp=False)
    names = [".notdef"] + [f"s{i}_{k}" for k in range(1, font["maxp"].numGlyphs)]
    font.setGlyphOrder(names)
    for tag in font.keys():
        if tag != "GlyphOrder":
            font[tag]
    for name in names:
        font["glyf"][name].expand(font["glyf"])
    for cp, name in font.getBestCmap().items():
        if cp in take:
            cmap[cp] = name
    halt.update(halt_values(font))
    if base is None:
        base, order = font, list(names)
        continue
    if [(a.axisTag, a.minValue, a.maxValue) for a in font["fvar"].axes] != [(a.axisTag, a.minValue, a.maxValue) for a in base["fvar"].axes]:
        sys.exit(f"字重軸不同，不能合：{path}")
    for name in names[1:]:
        base["glyf"].glyphs[name] = font["glyf"].glyphs[name]
        base["gvar"].variations[name] = font["gvar"].variations.get(name, [])
        base["hmtx"].metrics[name] = font["hmtx"].metrics[name]
        base["vmtx"].metrics[name] = font["vmtx"].metrics[name]
    order += names[1:]

missing = sorted(want - cmap.keys())
if missing:
    print("套件裡沒有這幾個字（畫面上會用系統字）：" + " ".join(f"U+{cp:04X}" for cp in missing), file=sys.stderr)

base.setGlyphOrder(order)
base["glyf"].glyphOrder = order
tables = []
for cls, fmt, enc, chars in (
    (cmap_format_4, 4, 1, {c: n for c, n in cmap.items() if c < 0x10000}),
    (cmap_format_12, 12, 10, cmap),
):
    t = cls(fmt)
    t.platformID, t.platEncID, t.language, t.cmap = 3, enc, 0, chars
    if fmt == 12:
        t.reserved = t.length = t.nGroups = 0
    tables.append(t)
base["cmap"].tables = tables

gpos = base["GPOS"].table
gpos.LookupList.Lookup.append(buildLookup(buildSinglePos(halt, base.getReverseGlyphMap(rebuild=True))))
gpos.LookupList.LookupCount = len(gpos.LookupList.Lookup)
records = [r for r in gpos.FeatureList.FeatureRecord if r.FeatureTag == "halt"]
if not records:
    sys.exit("Latin 那一片沒有 halt，補不進去（套件改版了？）")
for record in records:
    record.Feature.LookupListIndex = [gpos.LookupList.LookupCount - 1]
    record.Feature.LookupCount = 1

add_HVAR(base)
base.flavor = "woff2"
base.save(out)
print(f"{out}：{len(cmap)} 字、{os.path.getsize(out)} bytes")

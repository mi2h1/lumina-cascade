# 同梱の書体（lc-mincho / lc-display）に字を足す道具。いま入っている字に、引数の字を加えて作り直す。
# 元の書体（OFL）は https://fonts.google.com の Shippori Mincho B1（ExtraBold）と Dela Gothic One
# 使い方：python src/pusher/tools/fonts.py <ttf のあるフォルダ> <足す字>
import glob, os, sys
from fontTools import subset
from fontTools.ttLib import TTFont

src, add = sys.argv[1], sys.argv[2]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'fonts')
for pattern, name in [('*ShipporiMinchoB1-ExtraBold.ttf', 'lc-mincho'), ('*DelaGothicOne-Regular.ttf', 'lc-display')]:
    path = os.path.join(out, name + '.woff2')
    old = TTFont(path)
    want = set(old.getBestCmap()) | {ord(c) for c in add}
    font = TTFont(glob.glob(os.path.join(src, pattern))[0])
    opt = subset.Options()
    opt.name_IDs = ['*']
    opt.layout_features = sorted({r.FeatureTag for t in ('GSUB', 'GPOS') if t in old and old[t].table.FeatureList for r in old[t].table.FeatureList.FeatureRecord})
    s = subset.Subsetter(opt)
    s.populate(unicodes=want)
    s.subset(font)
    missing = want - set(font.getBestCmap())
    font.flavor = 'woff2'
    font.save(path)
    print(name, len(want), 'missing:', [hex(m) for m in missing], os.path.getsize(path))

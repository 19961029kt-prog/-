import ezdxf, random, sys
out=sys.argv[1]
for side in ('old','new'):
    d=ezdxf.new('R2010',setup=True); d.header['$INSUNITS']=4; m=d.modelspace(); r=random.Random(9)
    d.layers.add('破線',linetype='DASHED',color=5)
    m.add_lwpolyline([(0,0),(841,0),(841,594),(0,594)],close=True)
    for i in range(20000):
        x=r.uniform(10,820); y=r.uniform(10,580); L=r.uniform(2,20); a=r.uniform(0,6.283)
        import math
        m.add_line((x,y),(x+L*math.cos(a),y+L*math.sin(a)),dxfattribs={'layer':'破線' if i%5==0 else '0','lineweight':50 if i%3==0 else 25})
    for i in range(800): m.add_text(f'{i}k{r.randint(100,999)}',dxfattribs={'height':2.5}).set_placement((r.uniform(10,800),r.uniform(10,580)))
    if side=='new': m.add_line((400,300),(460,300),dxfattribs={'color':1})
    d.saveas(f'{out}/heavy_{side}.dxf')

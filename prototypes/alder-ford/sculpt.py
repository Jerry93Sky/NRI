"""Original animal studies in metres. Offline only.
NumPy 2.5.5, scikit-image 0.26.0, fast-simplification 0.2.0.
"""
import json
from pathlib import Path
import fast_simplification as simplify
import numpy as np
from skimage.measure import marching_cubes


def sculpt(kind):
    horse = kind == 'horse'
    sheep = kind == 'sheep'
    step = .014 if horse else .008
    origin = np.array([-.48, -.07, -1.42 if horse else -1.16])
    extent = [.48, 2.36, 1.68] if horse else [.48, 1.18, 1.08]
    grid = [np.arange(a, b, step, dtype='f') for a, b in zip(origin, extent)]
    field = np.full(tuple(map(len, grid)), 1, dtype='f')

    def volume(x, y, z, w, h, d, tilt=0, blend=.035):
        # Polynomial smooth union of rotated, truncated distance fields.
        c, s = np.cos(tilt), np.sin(tilt)
        radius = np.array([w, abs(c)*h + abs(s)*d, abs(s)*h + abs(c)*d])*(1+blend/min(w,h,d))
        bounds = tuple(slice(*np.searchsorted(a, [p-r, p+r])) for a,p,r in zip(grid,(x,y,z),radius))
        X,Y,Z = np.meshgrid(*(a[b]-p for a,b,p in zip(grid,bounds,(x,y,z))),indexing='ij',sparse=True)
        dist = (np.sqrt((X/w)**2+((Y*c+Z*s)/h)**2+((Z*c-Y*s)/d)**2)-1)*min(w,h,d)
        prev = field[bounds]
        prev[:] = np.minimum(prev,dist)-np.maximum(blend-np.abs(prev-dist),0)**2/(4*blend)

    def limb(x, a, b, width, depth):
        y,z = a
        u,v = b
        volume(x,(u+y)/2,(v+z)/2,width,np.hypot(u-y,v-z)*.62,depth,np.arctan2(v-z,u-y),width*.65)

    if horse:
        volume(0,1.22,.08,.314,.377,.772,-.06,.1)
        volume(0,1.315,-.524,.313,.325,.378,0,.12)
        volume(0,1.38,.42,.248,.292,.382,-.42,.09)
        volume(0,1.626,.694,.196,.521,.241,.624,.086)
        volume(0,1.79,.746,.127,.361,.159,.64,.082)
        volume(0,1.89,.978,.137,.198,.201,-.49,.045)
        volume(0,1.749,1.134,.109,.264,.122,-.711,.04)
        volume(0,1.582,1.276,.116,.104,.129,-.65,.03)
        volume(0,1.675,1.117,.089,.222,.087,-.825,.035)
        for s in [-1,1]:
            x = .182*s
            volume(x,1.186,.471,.131,.371,.21,-.254,.064)
            volume(x,1.186,-.537,.152,.381,.264,.087,.081)
            volume(x,1.065,-.446,.129,.256,.177,-.46,.06)
            for front in [True,False]:
                shift = s*(.052 if front else -.081)
                hip,knee,hock = ((1.24,.5),(.911,.445),(.519,.508+shift)) if front else ((1.26,-.56),(.877,-.395),(.55,-.695+shift))
                limb(x,hip,knee,.104,.134)
                limb(x,knee,hock,.066,.081)
                volume(x,*hock,.055,.086,.063,0,.031)
                ankle = (.172,hock[1]+(.012 if front else .053))
                limb(x,hock,ankle,.042,.044)
                volume(x,*ankle,.049,.063,.056,0,.018)
                limb(x,ankle,(.062,ankle[1]+.045),.044,.05)
    elif sheep:
        volume(0,.569,0,.251,.285,.536)
        volume(0,.61,-.321,.231,.25,.236)
        volume(0,.689,.389,.166,.251,.18,.48)
        volume(0,.811,.551,.108,.13,.151,-.43)
        volume(0,.736,.656,.077,.148,.086,-.911)
    else:
        volume(0,.563,.125,.139,.194,.327,.15)
        volume(0,.606,-.158,.115,.129,.322,-.14)
        volume(0,.589,-.327,.124,.147,.165)
        volume(0,.707,.36,.158,.264,.184,.692)
        volume(0,.802,.483,.121,.156,.143,.59)
        volume(0,.84,.57,.106,.111,.135)
        volume(0,.8,.708,.064,.053,.138,.179,.022)
        volume(0,.756,.676,.059,.034,.14,.123,.012)
        volume(0,.545,-.515,.064,.185,.084,.815)
        volume(0,.383,-.704,.086,.25,.092,.872)
        volume(0,.261,-.879,.052,.14,.065,1.099)
    if not horse:
        for s in [-1,1]:
            for front in [True,False]:
                x = (.139 if sheep else .084)*s
                z = .302 if front else -.323
                hock = (.236,z+(.012 if front else -.087)+s*.049)
                knee = (.368,z+(-.042 if front else .086))
                ankle = (.082,hock[1]+(.002 if front else .027))
                volume(x,.531,z,.089 if sheep else .067,.211,.119 if sheep else .097,-.31 if front else -.43)
                limb(x,(.537,z),knee,.055,.079)
                limb(x,knee,hock,.034,.04)
                limb(x,hock,ankle,.025,.026)
                limb(x,ankle,(.04,ankle[1]+.025),.029,.03)
                if not sheep:
                    volume(x,.041,ankle[1]+.049,.045,.039,.073,0,.018)
    verts,faces,_,_ = marching_cubes(field,0,spacing=(step,)*3,allow_degenerate=False)
    verts,faces = simplify.simplify(verts+origin,faces,target_count=12500 if horse else 9400)
    if sheep:
        x,y,z = verts.T
        curls = np.sin(108*z+2*np.cos(79*y))*np.cos(92*x+np.sin(97*z))*np.sin(122*y+np.cos(101*x))
        verts += (.009*curls*np.clip((y-.28)*9,0,1)*np.clip((.55-z)*11,0,1))[:,None]*np.sign(verts-[0,.57,0])
    a,b,c = verts[faces].transpose(1,0,2)
    if (a*np.cross(b,c)).sum()<0:
        faces=faces[:,::-1]
    print(kind,len(faces),verts.min(0),verts.max(0))
    return [np.rint(verts.ravel()*10000).astype(int).tolist(),faces.ravel().tolist()]


if __name__ == '__main__':
    data = {k:sculpt(k) for k in ('horse','wolf','sheep')}
    Path(__file__).with_name('materials').joinpath('herd.json').write_text(json.dumps(data,separators=(',',':')))

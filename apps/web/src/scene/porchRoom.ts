// Room axes in metres: right along the bay, up, and inward from the glass.
// Intersect each eye's ray with the room and its furnishings, back to front.
export const porchRoom = /* glsl */ `
float inset(vec2 p, vec2 size) {
  vec2 d = abs(p)-size;
  return 1.-smoothstep(-.006,.006,max(d.x,d.y));
}

vec3 porchView(vec2 pane, float bayPane, vec3 reflectedRay, float warp,
               float lightOn, float tv, float day, float time) {
  float side = step(4.,bayPane);
  vec2 eye = vec2((mod(bayPane,4.)-1.5)*.79+(pane.x-.5)*.72,(.5-pane.y)*1.57);
  vec2 slope = reflectedRay.zy/max(.035,-reflectedRay.x);
  slope += vec2(warp,-warp)*.004;
  float mirrorX = 1.-2.*side;
  eye.x *= mirrorX;
  slope.x *= mirrorX;
  vec2 walls = (mix(vec2(-1.68,-1.4),vec2(1.68,1.16),step(vec2(0.),slope))-eye)
             / (mix(vec2(-1.),vec2(1.),step(vec2(0.),slope))*max(abs(slope),vec2(.0001)));
  float depth = min(2.12,min(walls.x,walls.y));
  vec2 p = eye + slope*depth;
  vec3 wall = mix(vec3(.53,.32,.17),vec3(.29,.40,.32),side);
  vec3 room = wall*(.74+.17*p.y);
  vec3 wood = vec3(.18,.068,.031);
  if(depth>=2.12) {
    // Framed winter landscape and chair rail on the far wall.
    vec2 art = p-vec2(.22,.37);
    room = mix(room,wood,inset(art,vec2(.58,.38)));
    room = mix(room,vec3(.83,.71,.53),inset(art,vec2(.535,.335)));
    float hill = .048*sin(art.x*9.)-.055;
    vec3 printColor = mix(vec3(.13,.25,.32),vec3(.69,.73,.72),step(art.y,hill));
    for(int i=0;i<3;i++){
      float k=float(i);
      if(abs(art.x+.29-k*.12)<(.18-.05*k-art.y)*.24 && art.y>-.14)
        printColor=vec3(.045,.095,.082);
    }
    room = mix(room,printColor,inset(art,vec2(.47,.27)));
    if(p.y<-.26) room*=.53;
    if(abs(p.y+.26)<.04) room=wood;
  } else if(walls.y<walls.x) {
    room = p.y>0. ? vec3(.54,.44,.34) : wood;
    room *= .72+.25*smoothstep(0.,.55,1.68-abs(p.x));
  } else {
    room *= .60+.14*depth;
    if(depth>1.91) room*=.7;
  }
  room *= .65+.35*smoothstep(0.,.22,1.68-abs(p.x)+max(0.,2.12-depth));
  // Books and shelf at a separate depth.
  if(depth>1.54){
    vec2 q = eye+slope*1.54;
    if(q.x<-.70 && q.x> -1.54 && q.y<.78) {
      room=wood;
      float shelf=mod(.78-q.y,.38);
      float book=floor((q.x+1.5)*14.);
      if(shelf>.035 && abs(q.x+1.12)<.375){
        room*=.32;
        if(shelf>.07+.1*fract(book*.71)) {
          room=mix(vec3(.33,.072,.04),vec3(.05,.18,.17),fract(book*.38));
          if(abs(shelf-.29)<.012)room+=vec3(.38,.24,.09);
          room*=.7+.3*fract(q.x*14.);
        }
      }
    }
  }
  float pass=mod(time+side*21.,49.)*.46-2.;
  vec2 local=eye+slope*1.25-vec2(pass,.04);
  float shadow=min(length(local)-.13,length((local+vec2(0.,.54))*vec2(1.,.46))-.245);
  if(depth>1.25)room*=1.-.68*(1.-smoothstep(-.02,.045,shadow))*lightOn*(1.-day);

  // View-relative cross section through a round table lamp.
  vec2 axis=vec2(.38,.79);
  float t=dot(axis-vec2(eye.x,0.),vec2(slope.x,1.))/(1.+slope.x*slope.x);
  vec2 q=vec2((eye.x+slope.x*t-axis.x)*sqrt(1.+slope.x*slope.x),eye.y+slope.y*t);
  float glow=exp(-3.6*length(q-vec2(0.,.17)));
  if(t>0. && t<depth) {
    room+=vec3(.85,.42,.09)*glow*lightOn;
    if(abs(q.x)<.42 && q.y<-.38)room=wood*(q.y>-.44?1.4:.64);
    if(abs(q.x)<.021 && q.y<.18 && q.y>-.35) room=vec3(.39,.22,.07);
    vec2 vase=(q-vec2(0.,-.236))/vec2(.112,.15);
    if(length(vase)<1.)room=vec3(.11,.24,.21)*(.47+.6*(1.-vase.x));
    if(abs(q.x)<.137 && q.y<-.349 && q.y>-.38)room=wood;
    float radius=.27-.30*q.y;
    if(q.y>.015 && q.y<.34 && abs(q.x)<radius){
      room=mix(vec3(.65,.52,.36),vec3(1.45,.84,.33),lightOn)*(1.-.32*pow(abs(q.x)/radius,2.)+.045*cos(q.x*150.));
      if(q.y<.035 || q.y>.318) room*=.48;
    }
  }
  // A taper and brass holder just behind the glass.
  vec2 c=eye+slope*.17-vec2(-.36,-.36);
  if(depth>.17) {
    if(abs(c.x)<.084 && c.y<-.26) room=vec3(.46,.26,.06);
    if(abs(c.x)<.029 && c.y<0. && c.y>-.27) room=vec3(.96,.74,.46);
    vec2 flame=(c-vec2(.006*sin(time*5.),.045))/vec2(.023,.056);
    room+=vec3(1.,.45,.08)*exp(-length(c)*11.)*lightOn;
    if(lightOn>.5 && length(flame)<1.) room=vec3(2.,1.6,.72);
  }
  vec2 curtain=eye+slope*.065;
  if(abs(curtain.x)>1.23+.12*cos(curtain.y*4.))
    room=mix(vec3(.35,.074,.04),vec3(.07,.22,.16),side)*(.72+.26*cos(curtain.x*62.));
  return room*(vec3(.065,.09,.15)+day*.29+vec3(.95,.78,.58)*lightOn+
    vec3(.56,1.5,3.)*tv);
}
`;

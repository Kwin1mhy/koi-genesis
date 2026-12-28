/** GLSL ทั้งหมดของฉาก ไม่ใช้รูปภาพหรือโมเดลสำเร็จรูป */
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
#define TAU 6.2831853
`;
const LIGHT = `
uniform vec3 uSun, uAmb, uWater;
uniform float uNight;
const vec3 L = vec3(-.46,.52,.72);
`;
const HASH = `
float h11(float n){return fract(sin(n*127.1)*43758.5453);}
vec2 h22(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}
`;

export const quadVS = `${HEAD}
out vec2 uv;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0,1);}`;

/** noise แบบต่อขอบได้ อบใส่เท็กซ์เจอร์ครั้งเดียว ประหยัดการคำนวณทุกเฟรม */
export const noiseFS = `${HEAD}${HASH}
in vec2 uv; out vec4 o;
float vn(vec2 p,float per,float s){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 #define H(a) h22(mod(i+a,per)+s).x
 return mix(mix(H(vec2(0,0)),H(vec2(1,0)),f.x),mix(H(vec2(0,1)),H(vec2(1,1)),f.x),f.y);}
float fbm(vec2 u,float per,float s,int oct){float a=.5,r=0.,n=0.;for(int i=0;i<oct;i++){r+=a*vn(u*per,per,s+float(i)*17.);n+=a;a*=.5;per*=2.;}return r/n;}
void main(){o=vec4(fbm(uv,4.,3.,5),fbm(uv,6.,41.,3),fbm(uv,32.,77.,3),fbm(uv,8.,113.,2));}`;

/** พื้นบ่อ: กรวดหลายขนาดจาก Voronoi คำนวณแสงจากความสูง วาดครั้งเดียวต่อขนาดจอ */
export const floorFS = `${HEAD}${HASH}
in vec2 uv; out vec4 o; uniform vec2 uWorld; uniform sampler2D uNoise;
vec4 stones(vec2 p){ // สูง, id, ระยะขอบ
 vec2 g=floor(p),f=fract(p);float a=9.,b=9.;vec2 id=vec2(0);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=vec2(x,y),r=h22(g+c);vec2 d=c+.5+(r-.5)*.78-f;
  float an=r.x*6.;d=mat2(cos(an),-sin(an),sin(an),cos(an))*d;d.x*=.78+.4*r.y;
  float q=length(d);if(q<a){b=a;a=q;id=g+c;}else if(q<b)b=q;}
 float e=b-a;return vec4(smoothstep(0.,.42,e)*(.55+.45*h22(id+9.).x),h22(id),e);}
float hgt(vec2 p){float n=texture(uNoise,p*.11).r;
 float big=stones(p*1.15+n*.5).x,mid=stones(p*2.7+3.7).x,sm=stones(p*6.5+11.).x;
 return max(max(big*.95*smoothstep(.44,.54,texture(uNoise,p*.045+.3).g),mid*.5),sm*.24);}
void main(){
 vec2 p=uv*uWorld;float e=.012;
 float n0=texture(uNoise,p*.11).r;
 float h=hgt(p),hx=hgt(p+vec2(e,0)),hy=hgt(p+vec2(0,e));
 vec3 n=normalize(vec3((h-hx)/e*.32,(h-hy)/e*.32,1.));
 vec4 B=stones(p*1.15+n0*.5),M=stones(p*2.7+3.7),S=stones(p*6.5+11.);
 float bm=smoothstep(.44,.54,texture(uNoise,p*.045+.3).g);
 vec4 s=S;if(M.x*.5>S.x*.24)s=M;if(B.x*.95*bm>max(M.x*.5,S.x*.24))s=B;
 vec3 c=mix(vec3(.33,.36,.33),vec3(.62,.57,.46),s.y);c=mix(c,vec3(.36,.46,.47),step(.72,s.z)*.8);c=mix(c,vec3(.56,.4,.3),step(.9,s.y)*.55);
 float gr=texture(uNoise,p*.9).b;c*=.72+.56*gr;
 c*=mix(.42,1.,smoothstep(0.,.3,h));c=mix(vec3(dot(c,vec3(.33))),c,1.15);
 float d=max(dot(n,normalize(vec3(-.46,.52,.72))),0.);c*=.32+.95*d;
 float moss=smoothstep(.48,.68,texture(uNoise,p*.07+.7).r+.16*(gr-.5));c=mix(c,vec3(.17,.27,.12)*(.6+.8*gr),moss*.72);
 o=vec4(c,h);}`;

/** สมการคลื่นบนกริด: r=ความสูง, g=ความสูงก่อนหน้า */
export const rippleFS = `${HEAD}
in vec2 uv; out vec4 o; uniform sampler2D uH; uniform vec2 uPx, uWorld; uniform vec4 uDrops[24]; uniform int uN;
void main(){vec2 c=texture(uH,uv).rg;
 float s=texture(uH,uv+vec2(uPx.x,0)).r+texture(uH,uv-vec2(uPx.x,0)).r+texture(uH,uv+vec2(0,uPx.y)).r+texture(uH,uv-vec2(0,uPx.y)).r;
 float v=(s*.5-c.g);v=mix(c.r,v,.93)*.988;
 vec2 p=uv*uWorld;for(int i=0;i<24;i++){if(i>=uN)break;vec4 d=uDrops[i];float q=length(p-d.xy)/d.z;v+=d.w*exp(-q*q);}
 o=vec4(clamp(v,-2.,2.),c.r,0,1);}`;

/** แสงระยิบใต้น้ำ + การโฟกัสแสงจริงจากความโค้งของคลื่น (laplacian) */
export const causticFS = `${HEAD}${HASH}
in vec2 uv; out vec4 o; uniform vec2 uWorld,uPx; uniform float uT; uniform sampler2D uNoise,uH;
float web(vec2 p,float t){vec2 g=floor(p),f=fract(p);float a=9.,b=9.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=vec2(x,y),r=h22(g+c);vec2 d=c+.5+.42*sin(t+r*TAU)-f;float q=dot(d,d);if(q<a){b=a;a=q;}else if(q<b)b=q;}
 return exp(-(sqrt(b)-sqrt(a))*9.);}
void main(){vec2 p=uv*uWorld;
 vec2 w=(vec2(texture(uNoise,p*.05+uT*.006).r,texture(uNoise,p*.05-uT*.005+.5).g)-.5)*2.6;
 float c=web(p*.95+w,uT*.75)*.75+web(p*1.7-w*.8+5.,uT*.95)*.5;
 c*=.35+1.3*texture(uNoise,p*.035+uT*.004).g;
 float h=texture(uH,uv).r;vec2 e=uPx*1.5;
 float lap=texture(uH,uv+vec2(e.x,0)).r+texture(uH,uv-vec2(e.x,0)).r+texture(uH,uv+vec2(0,e.y)).r+texture(uH,uv-vec2(0,e.y)).r-4.*h;
 o=vec4(clamp(c*.62,0.,1.),clamp(.5-lap*2.4,0.,1.),0,1);}`;

/** รวมพื้นบ่อกับเงาและแสง */
export const bedFS = `${HEAD}${LIGHT}
in vec2 uv; out vec4 o; uniform sampler2D uFloor,uCaus,uShadow,uNoise; uniform vec2 uWorld; uniform float uCausK,uMurk;
void main(){vec2 p=uv*uWorld;vec4 f=texture(uFloor,uv);
 vec2 c=texture(uCaus,uv+vec2(.004,-.006)*f.a).rg;vec2 s=vec2(0);float z=0.;
 for(int i=0;i<12;i++){float a=float(i)*2.4,r=sqrt(float(i)+.5)*.045;vec2 d=vec2(cos(a),sin(a))*r;
  s.r+=texture(uShadow,uv+d/uWorld).r;s.g+=texture(uShadow,uv+d*2.6/uWorld).g;z+=1.;}s/=z;
 float shade=(1.-.8*s.r)*(1.-.66*s.g);
 float lit=(c.r*1.7+(c.g-.5)*2.4)*uCausK*shade;
 vec3 col=f.rgb*(uAmb*.62+uSun*(.36*shade+max(lit,-.2)));
 float deep=texture(uNoise,p*.028+.15).r;float vig=length((uv-.5)*vec2(1.05,1.15));
 float fog=clamp(.54+.75*(deep-.42)+.3*vig*vig+uMurk*.35,0.,.92);
 col=mix(col,uWater*(uAmb*.9+uSun*.35)*(1.-.35*vig),fog);
 o=vec4(col*(.38+.62*shade),1);}`;

export const fishVS = `${HEAD}
layout(location=0) in vec2 aPos; layout(location=1) in vec3 aUV; layout(location=2) in vec2 aTan; layout(location=3) in vec2 aQ;
uniform vec2 uWorld,uOff; out vec3 v; out vec2 tn,q,wp;
void main(){v=aUV;tn=aTan;q=aQ;wp=aPos/uWorld;gl_Position=vec4((aPos+uOff)/uWorld*2.-1.,0,1);}`;

export const fishShadowFS = `${HEAD}
in vec3 v; in vec2 tn,q,wp; out vec4 o; uniform float uK;
void main(){float a=v.z<.5?1.:.35;o=vec4(a*uK,0,0,1);}`;

/** ตัวปลา: part 0 ลำตัว, 1 ครีบ, 2 หาง, 3 ครีบหลัง, 4 หนวด */
export const fishFS = `${HEAD}${LIGHT}
in vec3 v; in vec2 tn,q,wp; out vec4 o;
uniform sampler2D uNoise,uCaus,uShadow; uniform vec3 uBase,uHi,uSumi; uniform vec4 uPat; uniform vec4 uGlow; uniform float uSeed,uDepth,uCausK,uMurk,uPick,uIris,uFade,uPale,uTime; uniform int uType;
float N(vec2 p,float s){return texture(uNoise,p+vec2(s*.37,s*.71)).r;}
void main(){
 float u=v.x,w=v.y;vec3 c;float a=1.;vec3 n=vec3(0,0,1);float gloss=0.;
 float side=abs(w);
 // ลายสี: ใช้พิกัดบนผิวตัวปลา จึงติดไปกับตัวตอนโค้ง
 float edge=(texture(uNoise,q*5.+uSeed).b-.5)*.05;
 float hn=N(q*vec2(.92,1.15),uSeed)+edge, sn=N(q*vec2(1.25,1.4),uSeed+5.3)+edge;
 float hi=uPat.x>0.?smoothstep(.0,.022,hn-(.70-.42*uPat.x)):0.;
 float su=uPat.y>0.?smoothstep(.0,.02,sn-(.76-.42*uPat.y)):0.;
 if(uType==1){hi=1.-smoothstep(.036,.042,length((q-vec2(.115,0))*vec2(.9,1.)));su=0.;}
 if(uType==2){hi=smoothstep(.62,.86,side+(hn-.5)*.5)*step(.1,u);su=0.;}
 if(v.z<.5){
  float th=asin(clamp(w,-1.,1.));
  n=normalize(vec3(vec2(-tn.y,tn.x)*w,sqrt(max(1.-w*w,0.))+.12));
  if(u<.09)n=normalize(n+vec3(tn*(.09-u)*9.,0));
  c=mix(uBase,uHi,hi);c=mix(c,uSumi,su);
  if(uIris>0.){vec3 rb=.5+.5*cos(TAU*(vec3(0.,.33,.67)+u*1.3+w*.35+hn*1.6+uTime*.05));c=mix(c,c*.45+rb*.75,.62*uIris);}
  float body=smoothstep(.17,.25,u)*smoothstep(1.,.9,u);
  vec2 s=vec2(u*40.,th*4.6+.5);float fx=fwidth(s.x);s.x+=.5*mod(floor(s.y),2.);vec2 f=fract(s)-.5;
  float net=smoothstep(.27,.52,length(f*vec2(.95,1.02)));
  float lit=smoothstep(.5,.1,length(f+vec2(.16,0)));
  float fw=clamp(1.-fx*.9,0.,1.)*body;
  c=mix(c,c*mix(vec3(.42,.36,.36),uSumi,uType==2?.75:.2),net*uPat.z*fw);
  c+=c*lit*uPat.z*.45*fw;
  n=normalize(n+vec3(tn*f.x+vec2(-tn.y,tn.x)*f.y,0.)*.22*fw*(uPat.z+uPat.w*.4));
  float ridge=exp(-w*w*46.)*smoothstep(.16,.32,u);c*=1.-.13*ridge;
  float gill=exp(-pow((u-.2-.018*(1.-w*w))*95.,2.))*smoothstep(.25,.7,side);c*=1.-.42*gill;
  c=mix(c,c*vec3(1.,.9,.85),smoothstep(.2,.1,u)*.5);
  vec2 eq=vec2(q.x-.083,abs(q.y)-.0605);float ed=length(eq*vec2(.9,1.25));
  c=mix(c,vec3(.72,.55,.25),smoothstep(.0135,.0115,ed)*.8);c=mix(c,vec3(.015),smoothstep(.0098,.0078,ed));
  c+=smoothstep(.0036,.002,length(eq-vec2(-.002,.0005)))*.9;
  c*=1.-.55*smoothstep(.0052,.003,length(vec2(q.x-.034,abs(q.y)-.022)));
  gloss=.5+uPat.w*.75;
  float fwv=fwidth(w);a=1.-smoothstep(1.-fwv*1.6,1.,side);
 }else if(v.z<3.5){
  float r=u;float ray=.5+.5*cos(w*(v.z<1.5?30.:v.z<2.5?40.:44.));
  vec3 fc=mix(uBase,vec3(1.),.25);fc=mix(fc,uHi,(uType==2?.85:uPat.w>.5?.35:hi*.35)*(1.-r*.75));
  if(uPat.y>.4)fc=mix(fc,uSumi,smoothstep(.55,.1,r)*.75);
  c=fc*(.72+.38*ray);
  a=mix(.92,.34,smoothstep(0.,.95,r))*(.7+.3*ray);
  float lim=v.z<1.5?1.-.05*ray-.1*w*w:v.z<2.5?.6+.4*pow(abs(w),1.15)-.03*ray:.97;
  a*=1.-smoothstep(lim-.07,lim,r);a*=1.-smoothstep(.9,1.,side);
  if(v.z>2.5){a*=.85;c*=.93;}
  n=normalize(vec3(tn*.1+vec2(-tn.y,tn.x)*w*.35,1.));gloss=.25;
 }else{c=uBase*.8;a=.75;}
 float d=max(dot(n,normalize(L)),0.);
 vec2 cs=texture(uCaus,wp).rg;float pad=texture(uShadow,wp+vec2(-.004,.006)).g;
 float sh=1.-.62*pad;
 float ca=(cs.r*.75+(cs.g-.5)*1.4)*uCausK*sh;
 vec3 lc=uAmb*(.55+.45*n.z)*.74+uSun*(d*.8*sh+ca*.6*n.z);
 vec3 col=c*lc;
 vec3 hv=normalize(normalize(L)+vec3(0,0,1));float sp=pow(max(dot(n,hv),0.),mix(38.,16.,uPat.w));
 col+=(uSun*.8+uAmb*.2)*mix(vec3(1.),c*1.5,uPat.w)*sp*gloss*.55*sh;
 col*=mix(.45,1.,pow(max(n.z,0.),.55));
 float glowK=uGlow.a*(.22+.95*uNight)*(v.z<.5?max(hi,uIris*.6):.35*(1.-u))*(.8+.2*sin(uTime*1.7+u*7.));col+=uGlow.rgb*glowK;
 col=mix(col,vec3(dot(col,vec3(.33)))*1.1,uPale);
 float fog=clamp(uDepth*.5+uMurk*.22+.02,0.,.85);
 col=mix(col,uWater*(uAmb*.9+uSun*.35)*1.25,fog);a*=1.-uDepth*.18;
 col+=uPick*vec3(.25,.2,.1)*(1.-n.z);
 a*=uFade;o=vec4(col*a,a);}`;

/** ผิวน้ำ: หักเหภาพใต้น้ำ สะท้อนฟ้าและเงาไม้ ประกายแดด */
export const surfaceFS = `${HEAD}${LIGHT}
in vec2 uv; out vec4 o; uniform sampler2D uScene,uH,uNoise; uniform vec2 uWorld,uPx; uniform vec3 uSkyA,uSkyB; uniform float uT,uRain;
vec2 amb(vec2 p){float e=.012;
 #define A(q) (texture(uNoise,(q)*.105+uT*vec2(.011,.007)).a*.62+texture(uNoise,(q)*.19-uT*vec2(.009,.013)).a*.38)
 float h=A(p);return vec2(A(p+vec2(e*8.,0))-h,A(p+vec2(0,e*8.))-h)/(e*8.);}
void main(){vec2 p=uv*uWorld;vec2 e=uPx;
 vec2 g=vec2(texture(uH,uv+vec2(e.x,0)).r-texture(uH,uv-vec2(e.x,0)).r,texture(uH,uv+vec2(0,e.y)).r-texture(uH,uv-vec2(0,e.y)).r);
 vec2 am=amb(p);vec2 n=g*1.5+am*.2;
 vec2 r=-(g*.9+am*.075)*.11/uWorld*vec2(10.);r=clamp(r,-.04,.04);
 vec3 c;c.r=texture(uScene,uv+r*1.07).r;c.g=texture(uScene,uv+r).g;c.b=texture(uScene,uv+r*.93).b;
 vec2 q=p*.05+n*.16;float can=texture(uNoise,q*vec2(1.,.8)+vec2(.1,.3+uT*.0016)).r;float leaf=texture(uNoise,q*3.1).g;
 float sky=smoothstep(.45,.64,can+.24*(leaf-.5)+.12*(uv.y-.5));
 vec3 ref=mix(uSkyB,uSkyA,sky);float corner=smoothstep(.15,1.25,uv.y*.75+(1.-uv.x)*.6);
 float fr=.045+.2*corner*sky+.5*dot(n,n);
 c=mix(c,ref,clamp(fr,0.,.6));
 vec3 N=normalize(vec3(-n*1.7,1.));vec3 H=normalize(vec3(-.2,.23,1.));
 float s=pow(max(dot(N,H),0.),420.);c+=uSun*s*.16*(1.-uRain*.8);
 float rim=dot(g,vec2(-.66,.75));c+=(uSun*.55+uAmb*.35)*clamp(rim*1.5,-.12,.5);
 vec2 vv=uv-.5;c*=1.-.5*dot(vv,vv)*1.25;
 c=c*(1.+c*.12);c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.1);
 o=vec4(max(c,0.),1);}`;

export const objVS = `${HEAD}
uniform vec2 uWorld; uniform vec4 uObj; out vec2 p; out vec2 wp; // uObj: x,y,รัศมี,มุม
void main(){vec2 c=vec2((gl_VertexID&1)*2-1,(gl_VertexID>>1)*2-1)*1.18;p=c;float s=sin(uObj.w),k=cos(uObj.w);
 vec2 w=uObj.xy+mat2(k,s,-s,k)*c*uObj.z;wp=w/uWorld;gl_Position=vec4(w/uWorld*2.-1.,0,1);}`;

/** ใบบัว uMode 1 = เงาลงใต้น้ำ */
export const padFS = `${HEAD}${LIGHT}${HASH}
in vec2 p,wp; out vec4 o; uniform vec4 uObj; uniform float uSeed; uniform int uMode; uniform sampler2D uNoise;
void main(){float r=length(p),a=atan(p.y,p.x);
 float rim=.97+.018*sin(a*5.+uSeed)+.012*sin(a*11.+uSeed*2.);
 float notch=abs(a)-(.11+.1*r*r);
 float aa=fwidth(r)*1.3;float m=(1.-smoothstep(rim-aa,rim,r))*smoothstep(0.,aa/max(r,.05),notch);
 if(uMode==1){o=vec4(0,m*.95,0,1);return;}
 if(uMode==2){float s=(1.-smoothstep(.78,1.16,r));o=vec4(0,0,0,s*.42);return;}
 if(m<.003)discard;
 float rot=uObj.w;mat2 R=mat2(cos(rot),sin(rot),-sin(rot),cos(rot));
 vec2 np=p*uObj.z;float n1=texture(uNoise,np*.22+uSeed*.31).r,n2=texture(uNoise,np*.8+uSeed).b;
 float cnt=17.;float aw=a+.05*sin(r*7.+uSeed);float k=aw/TAU*cnt;float f=abs(fract(k)-.5)*2.;
 float vd=(1.-f)*r;float vein=exp(-pow(vd*cnt*.36/(.3+.25*(1.-r)),2.)*7.)*smoothstep(1.,.75,r);
 float br=abs(fract(k*2.+smoothstep(.45,1.,r)*.0)-.5)*2.;float v2=exp(-pow((1.-br)*r*7.,2.)*5.)*smoothstep(.5,.7,r)*smoothstep(1.,.85,r)*.6;
 vec3 g1=vec3(.12,.34,.12),g2=vec3(.36,.56,.17);
 vec3 c=mix(g1,g2,clamp(n1*1.35-.25+.22*r,0.,1.));
 c=mix(c,vec3(.55,.62,.22),smoothstep(.62,.8,n1+.2*h11(floor(uSeed)))*.5);
 c*=.84+.32*n2;c=mix(c,c*1.35+vec3(.05,.07,.02),(vein+v2)*.55);
 c=mix(c,vec3(.46,.2,.13),smoothstep(.93,.985,r/rim)*.65);
 // ผิวใบเป็นลอนระหว่างเส้นใบ ขอบงอขึ้นเล็กน้อย
 float und=cos(k*TAU)*.22*smoothstep(.1,.6,r);vec2 tang=vec2(-sin(a),cos(a)),rad=vec2(cos(a),sin(a));
 vec2 nl=tang*sin(k*TAU)*.2*r-rad*smoothstep(.8,1.,r)*.55+rad*.1*r+vec2(n1-.5,n2-.5)*.25;
 vec3 n=normalize(vec3(R*nl,1.));float d=max(dot(n,normalize(L)),0.);
 vec3 col=c*(uAmb*.62+uSun*(d*.98+und*.04));
 vec3 hv=normalize(normalize(L)+vec3(0,0,1));col+=(uSun*.7+uAmb*.3)*pow(max(dot(n,hv),0.),22.)*.2;
 // หยดน้ำบนใบ
 for(int i=0;i<4;i++){vec2 q=(h22(vec2(uSeed,float(i)*3.1))-.5)*1.15;float s=(.03+.045*h11(uSeed+float(i)*1.7))/sqrt(uObj.z+.2);vec2 e=(p-q)/s;float z=length(e);
  if(z<1.&&length(q)>.18){vec2 we=R*e;float b=1.-smoothstep(.85,1.,z);col=mix(col,col*(.72+.55*smoothstep(-.8,.9,dot(we,vec2(.6,-.7)))),b);
   col+=b*uSun*smoothstep(.34,.1,length(we-vec2(-.35,.4)))*.95;}}
 o=vec4(col*m,m);}`;

/** ดอกบัว (uKind 0) และกระทง (uKind 1) ซ้อนกลีบทีละชั้นจากนอกเข้าใน */
export const flowerFS = `${HEAD}${LIGHT}${HASH}
in vec2 p,wp; out vec4 o; uniform vec4 uObj; uniform float uTint,uOpen,uT,uSeed; uniform int uKind,uMode; uniform sampler2D uNoise;
void main(){
 if(uMode==1){float r=length(p);o=vec4(0,(1.-smoothstep(.55,.8,r))*.85,0,1);return;}
 float rot=uObj.w;mat2 R=mat2(cos(rot),sin(rot),-sin(rot),cos(rot));
 vec4 acc=vec4(0);
 {float r=length(p+transpose(R)*vec2(-.05,.07));acc.a=(1.-smoothstep(.35,1.05,r))*.4;}
 float a=atan(p.y,p.x),r=length(p);
 for(int l=0;l<5;l++){
  float fl=float(l),cnt=uKind==1?(l<2?14.:12.):(l<2?9.:l<4?8.:6.);
  float len=uKind==1?(l<2?.95-.13*fl:.72-.13*(fl-2.)):(1.-.165*fl)*mix(.62-.05*fl,1.,uOpen);
  float wid=uKind==1?(l<2?.13:.12):mix(.14,.262,uOpen)*(1.-.09*fl);
  float off=fl*.5+.13*fl;float k=a/TAU*cnt-off;
  for(int j=0;j<3;j++){
   float id=floor(k)+(j==0?-1.:j==1?1.:0.);float ca=(id+.5+off)/cnt*TAU;
   float jt=h11(mod(id,cnt)*3.7+fl*11.+uSeed);ca+=(jt-.5)*.13;float Ln=len*(.93+.12*jt);
   vec2 d=vec2(cos(ca),sin(ca));float x=dot(p,d)/Ln,y=dot(p,vec2(-d.y,d.x));
   if(x<0.||x>1.)continue;
   float hw=wid*pow(sin(3.14159*pow(x,.82)),.62)*(uKind==1&&l<2?1.-.55*x:1.);
   float e=abs(y)/max(hw,1e-4);float aa=fwidth(y)/max(hw,1e-4)*1.4;float m=1.-smoothstep(1.-aa,1.,e);
   if(m<=0.)continue;
   vec3 c;float sy=y/max(hw,1e-4);
   if(uKind==1){c=l<2?mix(vec3(.1,.3,.1),vec3(.35,.56,.2),x):mix(vec3(.86,.32,.03),vec3(1.,.74,.14),x);}
   else{vec3 tip=mix(vec3(.93,.33,.52),vec3(.99,.93,.86),uTint),bs=mix(vec3(1.,.87,.88),vec3(1.,.97,.85),uTint);
    c=mix(bs,tip,smoothstep(.2,1.,x)*(1.-.1*fl));c*=1.-.07*(.5+.5*cos(sy*17.));}
   // กลีบโค้งเป็นช้อน: ขอบยก ปลายเชิด
   vec2 nl=vec2(-d.y,d.x)*(-sy)*.55+d*(x-.45)*-.75;vec3 n=normalize(vec3(R*nl,1.));
   float df=max(dot(n,normalize(L)),0.);
   float ao=mix(.5,1.,smoothstep(.0,.62,x))*(1.-.22*smoothstep(.6,1.,e));
   vec3 col=c*(uAmb*.66+uSun*df*.86)*ao+c*uSun*.09*x;
   if(uKind==1)col+=c*vec3(1.,.55,.2)*uNight*(1.1-r)*.8;
   else col+=c*uNight*vec3(.1,.08,.14);
   acc.rgb=col*m+acc.rgb*(1.-m);acc.a=m+acc.a*(1.-m);
   }}
 if(uKind==0){float sr=.2*mix(.6,1.,uOpen);float st=.5+.5*cos(a*26.+sin(r*50.));float m=1.-smoothstep(sr*(.75+.25*st)-.02,sr*(.75+.25*st)+.01,r);
  vec3 c=mix(vec3(.98,.76,.2),vec3(.88,.5,.08),st*.5)*(uAmb*.6+uSun*.75)*mix(.7,1.15,smoothstep(0.,sr,r));acc.rgb=c*m+acc.rgb*(1.-m);acc.a=m+acc.a*(1.-m);}
 else{float m=1.-smoothstep(.15,.17,r);vec3 c=vec3(.95,.86,.62)*(uAmb*.7+uSun*.6+uNight*vec3(1.,.6,.25));acc.rgb=c*m+acc.rgb*(1.-m);acc.a=max(acc.a,m);
  float fk=.85+.15*sin(uT*9.+uSeed*5.)*sin(uT*5.3+uSeed);float g=exp(-r*r*70.)*fk;acc.rgb+=vec3(1.,.78,.4)*g*(.3+uNight*1.6);}
 o=acc;}`;

/** สไปรต์เล็กแบบ instanced: 0 กลีบดอกไม้, 1 อาหารปลา, 2 หิ่งห้อย, 3 แสงเทียน, 4 เส้นวาด, 5 ฟองอากาศ, 6 หัวใจ, 7 ไข่ปลา */
export const spriteVS = `${HEAD}
layout(location=0) in vec4 aA; layout(location=1) in vec3 aB; uniform vec2 uWorld; out vec2 p; flat out vec3 b; flat out float rot;
void main(){vec2 c=vec2((gl_VertexID&1)*2-1,(gl_VertexID>>1)*2-1);p=c;b=aB;rot=aA.w;float s=sin(aA.w),k=cos(aA.w);
 gl_Position=vec4((aA.xy+mat2(k,s,-s,k)*c*aA.z)/uWorld*2.-1.,0,1);}`;
export const spriteFS = `${HEAD}${LIGHT}
in vec2 p; flat in vec3 b; flat in float rot; out vec4 o;
void main(){float r=length(p);vec3 c;float a;
 vec2 lp=mat2(cos(rot),-sin(rot),sin(rot),cos(rot))*normalize(L).xy;
 if(b.x<.5){float x=(p.x+.8)/1.6;float hw=.5*pow(max(sin(3.14159*pow(clamp(x,0.,1.),.75)),0.),.7);float e=abs(p.y)/max(hw,.001);
  float aa=fwidth(p.y)/max(hw,.001);a=(1.-smoothstep(1.-aa*1.5,1.,e))*step(0.,x)*step(x,1.);
  c=mix(vec3(1.,.9,.9),mix(vec3(.96,.55,.66),vec3(1.,.82,.84),b.y),x);c*=.86+.3*dot(vec2(x-.5,-p.y),lp)+.08*cos(p.y*22.);
  c*=uAmb*.7+uSun*.72;
  float s=(1.-smoothstep(.2,.95,length(p+vec2(.0,.0)-lp*-.22)))*.28;o=vec4(c*a,max(a,s));o*=b.z;return;}
 if(b.x<1.5){a=1.-smoothstep(.62,.72,r);c=mix(vec3(.42,.22,.09),vec3(.74,.45,.2),clamp(dot(p,lp)*1.1+.5,0.,1.))*(uAmb*.6+uSun*.8);
  float s=(1.-smoothstep(.4,1.,r))*.35;o=vec4(c*a,max(a,s))*b.z;return;}
 if(b.x<2.5){float g=exp(-r*r*26.)+.28*exp(-r*r*5.);g*=smoothstep(1.,.6,r);o=vec4(vec3(.85,1.,.4)*g*b.z,0);return;}
 if(b.x<3.5){float g=exp(-r*r*4.2)*smoothstep(1.,.55,r);o=vec4(vec3(1.,.55,.2)*g*b.z,0);return;}
 if(b.x<4.5){float g=smoothstep(1.,0.,r);o=vec4(vec3(1.,.95,.82)*g*b.z*.5,g*b.z*.12);return;}
 if(b.x>6.5){a=1.-smoothstep(.8,.95,r);c=mix(vec3(1.,.66,.25),vec3(.95,.42,.12),r)*(uAmb*.7+uSun*.6);c=mix(c,vec3(.12,.06,.04),(1.-smoothstep(.2,.34,length(p-vec2(.15*sin(b.y*9.),.12))))*b.y);c+=smoothstep(.3,.1,length(p-lp*.45))*.55;o=vec4(c*a*.85,a*.75)*b.z;return;}
 if(b.x>5.5){vec2 q=vec2(p.x,p.y*1.05+.12);float hh=q.x*q.x+pow(q.y-.62*sqrt(abs(q.x)),2.);a=1.-smoothstep(.5,.58,hh);o=vec4(vec3(1.,.42,.5),1.)*a*b.z;return;}
 float ring=smoothstep(.55,.85,r)*(1.-smoothstep(.88,1.,r));float hl=smoothstep(.3,.08,length(p-lp*.6));o=vec4((uAmb*.4+uSun*.4)*(ring*.45+hl*.8)*b.z,ring*.1*b.z);}`;

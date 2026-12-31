/**
 * 불멸의 화로(누적 결제 2,000만) WebGL 불길 — 2026-12-31 시안(청염 G0 · 자염 · 비취 · 백은) 그대로.
 * 글자는 CSS(.fx-patron7, 엇갈려 빛나는 글자)가 그리고, 이 셰이더는 글자 뒤 캔버스에 불길만 그린다(겹침 방식, TitleGl overlay).
 * 글자마다 CSS 빛남 주기(3초, 짝수 글자 1.5초 늦게)에 맞춰 불길이 세진다 — 시계는 document.timeline(TitleGl이 맞춘다).
 * 12-31 '테두리가 지저분' 지적: 불길이 글자 윤곽에 붙어 어두운 띠가 생겼다 — 비우는 자리를 0.1em로 넓히고(core), 글자 둘레 빛(고리)은 없앴다(영원의 불꽃처럼 둘레는 비우고 불길만 위로),
 * 색 사다리 아래쪽(가장 어두운 남색)을 쓰지 않게 시작점을 올렸다(.3→.4).
 * 색은 `#define u_mode N`(1 청염 · 2 자염 · 3 비취 · 4 백은)으로 고른다. 모드 표는 patron-gl-modes.ts.
 * TitleGl이 동적 import로만 받는다.
 */
export const PATRON_TITLE_FRAG = `precision highp float;
uniform sampler2D u_tex;uniform vec2 u_res;uniform float u_t;uniform float u_em;uniform float u_lx[12];uniform float u_n;
float A(vec2 p){return texture2D(u_tex,p/u_res).a;}
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*nz(p);p*=2.03;a*=.5;}return v;}
float dilA(vec2 p,float r){float m=A(p);for(int i=0;i<12;i++){float a=float(i)*.5236;m=max(m,A(p+vec2(cos(a),sin(a))*r));}return m;}
#if u_mode == 2
vec3 ramp(float h){h=clamp(h,0.,1.);return h<.35?mix(vec3(.22,.06,.45),vec3(.55,.28,.95),h/.35):h<.65?mix(vec3(.55,.28,.95),vec3(.85,.7,1.),(h-.35)/.3):mix(vec3(.85,.7,1.),vec3(1.),(h-.65)/.35);}
#elif u_mode == 3
vec3 ramp(float h){h=clamp(h,0.,1.);return h<.35?mix(vec3(.02,.22,.16),vec3(.15,.7,.5),h/.35):h<.65?mix(vec3(.15,.7,.5),vec3(.6,1.,.85),(h-.35)/.3):mix(vec3(.6,1.,.85),vec3(1.),(h-.65)/.35);}
#elif u_mode == 4
vec3 ramp(float h){h=clamp(h,0.,1.);return h<.4?mix(vec3(.25,.3,.4),vec3(.62,.7,.82),h/.4):mix(vec3(.62,.7,.82),vec3(1.),(h-.4)/.6);}
#else
vec3 ramp(float h){h=clamp(h,0.,1.);return h<.35?mix(vec3(.06,.12,.42),vec3(.22,.42,.88),h/.35):h<.6?mix(vec3(.22,.42,.88),vec3(.45,.7,1.),(h-.35)/.25):h<.82?mix(vec3(.45,.7,1.),vec3(.8,.92,1.),(h-.6)/.22):mix(vec3(.8,.92,1.),vec3(1.),(h-.82)/.18);}
#endif
void main(){vec2 p=gl_FragCoord.xy;
float best=1e9;float wi=0.;for(int i=0;i<12;i++){if(float(i)>=u_n)break;float d=abs(p.x-u_lx[i]);if(d<best){best=d;float dl=mod(float(i),2.)>.5?1.5:0.;wi=.5-.5*cos(6.2832*(u_t-dl)/3.);}}
float core=dilA(p,u_em*.1);
float fn=fbm(vec2(p.x/u_em*3.,p.y/u_em*2.4-u_t*2.8));
float tg=0.;for(int j=1;j<10;j++){float fj=float(j);vec2 q=p-vec2((nz(vec2(p.x/u_em*3.,u_t*2.4+fj))-.5)*u_em*.3,fj*u_em*(.06+.035*wi));tg+=dilA(q,u_em*.07)*(1.-fj/10.);}
tg=tg/3.*smoothstep(.28,.7,fn)*(.6+.9*wi);
float f=clamp(tg*(1.-core),0.,1.);
gl_FragColor=vec4(clamp(ramp(.4+.45*fn+.2*wi),0.,1.)*f*.92,f*.92);}`;

// 체스 말 3D 렌더러 (레이마칭, 소프트 섀도, AO, 클리어코트). 결과: RGBA8 raw
// 사용법: pieces <piece:pnbrqk> <color:w|b> <W> <H> <SS> <out.raw> [elevationDeg]
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef struct { float x, y, z; } v3;
static inline v3 V(float x, float y, float z) { v3 r = {x, y, z}; return r; }
static inline v3 add(v3 a, v3 b) { return V(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline v3 sub(v3 a, v3 b) { return V(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline v3 mul(v3 a, float s) { return V(a.x * s, a.y * s, a.z * s); }
static inline v3 vmul(v3 a, v3 b) { return V(a.x * b.x, a.y * b.y, a.z * b.z); }
static inline float dot(v3 a, v3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline float len(v3 a) { return sqrtf(dot(a, a)); }
static inline v3 norm(v3 a) { return mul(a, 1.f / (len(a) + 1e-12f)); }
static inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static inline float mixf(float a, float b, float t) { return a + (b - a) * t; }
static inline float smin(float a, float b, float k) { float h = clampf(.5f + .5f * (b - a) / k, 0, 1); return mixf(b, a, h) - k * h * (1 - h); }
static inline float smax(float a, float b, float k) { return -smin(-a, -b, k); }
static inline float sstep(float a, float b, float x) { float t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

// ── 선반 가공(회전체) 단면: 제어점 → 촘촘한 표 → 살짝 부드럽게 ──
#define PN 2048
typedef struct { float y0, y1, rmax, r[PN], dr[PN]; } Prof;
static void prof_build(Prof *P, const float *pts, int n, float smooth) {
  P->y0 = pts[0]; P->y1 = pts[2 * (n - 1)];
  float tmp[PN];
  for (int i = 0; i < PN; i++) {
    float y = P->y0 + (P->y1 - P->y0) * i / (PN - 1), r = 0;
    for (int k = 0; k < n - 1; k++) {
      float ya = pts[2 * k], yb = pts[2 * k + 2];
      if (y >= ya && y <= yb) { float t = yb > ya ? (y - ya) / (yb - ya) : 0; r = mixf(pts[2 * k + 1], pts[2 * k + 3], t); break; }
    }
    tmp[i] = r;
  }
  int s = (int)(smooth / (P->y1 - P->y0) * PN);
  for (int i = 0; i < PN; i++) {
    float a = 0, w = 0;
    for (int k = -3 * s; k <= 3 * s; k++) { int j = i + k; if (j < 0 || j >= PN) continue; float g = s ? expf(-.5f * k * k / (float)(s * s)) : 1; a += tmp[j] * g; w += g; }
    P->r[i] = a / w;
  }
  P->rmax = 0; for (int i = 0; i < PN; i++) P->rmax = fmaxf(P->rmax, P->r[i]);
  for (int i = 0; i < PN; i++) { int a = i ? i - 1 : 0, b = i < PN - 1 ? i + 1 : PN - 1; P->dr[i] = (P->r[b] - P->r[a]) / ((b - a) * (P->y1 - P->y0) / (PN - 1)); }
}
static float lathe(const Prof *P, v3 p) {
  float t = (p.y - P->y0) / (P->y1 - P->y0) * (PN - 1);
  float dy = fmaxf(P->y0 - p.y, p.y - P->y1);
  float rr = hypotf(p.x, p.z);
  if (t < 0 || t > PN - 1) { float re = t < 0 ? P->r[0] : P->r[PN - 1]; float dx = fmaxf(rr - re, 0); return hypotf(dx, dy); }
  int i = (int)t; if (i >= PN - 1) i = PN - 2; float f = t - i;
  float r = mixf(P->r[i], P->r[i + 1], f), dr = mixf(P->dr[i], P->dr[i + 1], f);
  float d = (rr - r) / sqrtf(1 + dr * dr);
  d = fmaxf(d, rr - P->rmax);   // 가파른 곳에서 거리가 과소평가되는 것 보정
  return fmaxf(d, dy);
}
static float sph(v3 p, v3 c, float r) { return len(sub(p, c)) - r; }
static float rbox(v3 p, v3 c, v3 b, float r) {
  v3 q = V(fabsf(p.x - c.x) - b.x + r, fabsf(p.y - c.y) - b.y + r, fabsf(p.z - c.z) - b.z + r);
  return len(V(fmaxf(q.x, 0), fmaxf(q.y, 0), fmaxf(q.z, 0))) + fminf(fmaxf(q.x, fmaxf(q.y, q.z)), 0) - r;
}

// ── 공통 받침 (모든 말) ──
static Prof PB, PP, PR, PRt, PNk, PBs, PBm, PQ, PQc, PK, PKc;
#define S(...) ((const float[]){__VA_ARGS__}), (int)(sizeof((const float[]){__VA_ARGS__}) / sizeof(float) / 2)

// ── 나이트 머리: 옆모습 다각형 → 2D 거리장 격자 ──
#define KG 640
static float KX0 = -.36f, KX1 = .30f, KY0 = .06f, KY1 = .86f, kgrid[KG * KG];
static float knight_poly[] = {
  // x, y (왼쪽을 보는 말). 뒷목 → 갈기 → 귀 → 이마 → 코 → 입 → 턱 → 목 앞 → 가슴
  .205f, .13f, .215f, .22f, .205f, .32f, .180f, .42f, .145f, .52f, .100f, .605f, .060f, .665f, .040f, .700f,
  .052f, .760f, .038f, .800f, .012f, .772f, -.010f, .735f, -.040f, .715f, -.085f, .690f, -.135f, .645f,
  -.190f, .585f, -.240f, .525f, -.275f, .478f, -.292f, .440f, -.288f, .410f, -.262f, .392f, -.225f, .396f,
  -.205f, .380f, -.170f, .372f, -.120f, .385f, -.075f, .382f, -.040f, .355f, -.035f, .310f, -.070f, .255f,
  -.130f, .205f, -.175f, .160f, -.190f, .130f
};
static void knight_build(void) {
  int n = sizeof(knight_poly) / sizeof(float) / 2;
  // 차이킨 분할로 모서리를 둥글게
  float *P = malloc(sizeof(float) * 2 * 4096); int m = n; memcpy(P, knight_poly, sizeof(float) * 2 * n);
  for (int it = 0; it < 3; it++) {
    float *Q = malloc(sizeof(float) * 2 * 4096); int q = 0;
    for (int i = 0; i < m; i++) {
      float ax = P[2 * i], ay = P[2 * i + 1], bx = P[2 * ((i + 1) % m)], by = P[2 * ((i + 1) % m) + 1];
      Q[2 * q] = .75f * ax + .25f * bx; Q[2 * q + 1] = .75f * ay + .25f * by; q++;
      Q[2 * q] = .25f * ax + .75f * bx; Q[2 * q + 1] = .25f * ay + .75f * by; q++;
    }
    free(P); P = Q; m = q;
  }
  for (int j = 0; j < KG; j++) for (int i = 0; i < KG; i++) {
    float px = KX0 + (KX1 - KX0) * i / (KG - 1), py = KY0 + (KY1 - KY0) * j / (KG - 1);
    float d = 1e9f, s = 1;
    for (int a = 0, b = m - 1; a < m; b = a++) {
      float ex = P[2 * b] - P[2 * a], ey = P[2 * b + 1] - P[2 * a + 1], wx = px - P[2 * a], wy = py - P[2 * a + 1];
      float h = clampf((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1), dx = wx - ex * h, dy = wy - ey * h;
      d = fminf(d, dx * dx + dy * dy);
      int c1 = py >= P[2 * a + 1], c2 = py < P[2 * b + 1], c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    kgrid[j * KG + i] = s * sqrtf(d);
  }
  free(P);
}
static float knight2d(float x, float y) {
  float fx = (x - KX0) / (KX1 - KX0) * (KG - 1), fy = (y - KY0) / (KY1 - KY0) * (KG - 1);
  float ox = 0, oy = 0;
  if (fx < 0) { ox = -fx * (KX1 - KX0) / (KG - 1); fx = 0; } if (fx > KG - 1.001f) { ox = (fx - KG + 1.001f) * (KX1 - KX0) / (KG - 1); fx = KG - 1.001f; }
  if (fy < 0) { oy = -fy * (KY1 - KY0) / (KG - 1); fy = 0; } if (fy > KG - 1.001f) { oy = (fy - KG + 1.001f) * (KY1 - KY0) / (KG - 1); fy = KG - 1.001f; }
  int i = (int)fx, j = (int)fy; float u = fx - i, v = fy - j;
  float d = mixf(mixf(kgrid[j * KG + i], kgrid[j * KG + i + 1], u), mixf(kgrid[(j + 1) * KG + i], kgrid[(j + 1) * KG + i + 1], u), v);
  return d + hypotf(ox, oy);
}

static char PIECE = 'p';
static float base_sdf(v3 p) { return lathe(&PB, p); }
static float sdf(v3 p) {
  float d = base_sdf(p);
  switch (PIECE) {
  case 'p':
    d = smin(d, lathe(&PP, p), .006f);
    d = smin(d, sph(p, V(0, .445f, 0), .112f), .012f);
    break;
  case 'r': {
    d = smin(d, lathe(&PR, p), .006f);
    float top = lathe(&PRt, p);
    // 속을 파낸 성벽 머리
    top = smax(top, -(hypotf(p.x, p.z) < 10 ? fmaxf(hypotf(p.x, p.z) - .150f, .585f - p.y) : 1), .006f);
    // 성가퀴 홈 3개 (위에서 보면 6갈래)
    for (int k = 0; k < 3; k++) {
      float a = k * 3.14159265f / 3 + .26f, c = cosf(a), s = sinf(a);
      float u = c * p.x + s * p.z, w = -s * p.x + c * p.z;
      float slot = fmaxf(fmaxf(fabsf(w) - .030f, .575f - p.y), fabsf(u) - 1);
      (void)u; top = smax(top, -slot, .004f);
    }
    d = smin(d, top, .006f);
  } break;
  case 'b': {
    d = smin(d, lathe(&PBs, p), .006f);
    float m = lathe(&PBm, p);
    // 주교관의 비스듬한 홈
    float a = .75f, c = cosf(a), s = sinf(a);
    v3 q = sub(p, V(0, .655f, 0));
    float slab = fabsf(c * q.x + s * q.y) - .0075f;
    slab = fmaxf(slab, q.z + .045f);   // 앞쪽 바깥 부분만 얕게 파냄
    m = smax(m, -slab, .004f);
    d = smin(d, m, .008f);
    d = smin(d, sph(p, V(0, .805f, 0), .034f), .01f);
  } break;
  case 'q': {
    d = smin(d, lathe(&PQ, p), .006f);
    float c = lathe(&PQc, p);
    float ang = atan2f(p.z, p.x), rr = hypotf(p.x, p.z);
    float rim = .845f - .045f * (.5f - .5f * cosf(9 * ang));   // 왕관 테두리의 뾰족한 끝 9개
    c = smax(c, p.y - rim, .008f);
    c = smax(c, -(sph(p, V(0, .90f, 0), .125f)), .01f);         // 왕관 안쪽 오목
    d = smin(d, c, .006f);
    for (int k = 0; k < 9; k++) { float a = k * 6.2831853f / 9; d = smin(d, sph(p, V(.172f * cosf(a), .853f, .172f * sinf(a)), .019f), .006f); }
    d = smin(d, sph(p, V(0, .845f, 0), .055f), .02f);
    d = smin(d, sph(p, V(0, .91f, 0), .030f), .012f);
    (void)rr;
  } break;
  case 'k': {
    d = smin(d, lathe(&PK, p), .006f);
    d = smin(d, lathe(&PKc, p), .006f);
    float cr = rbox(p, V(0, .955f, 0), V(.022f, .085f, .022f), .006f);
    cr = smin(cr, rbox(p, V(0, .975f, 0), V(.068f, .022f, .022f), .006f), .004f);
    d = smin(d, cr, .008f);
  } break;
  case 'n': {
    d = smin(d, lathe(&PNk, p), .006f);
    float d2 = knight2d(p.x, p.y);
    // 두께: 목은 두껍고 코로 갈수록 얇게
    float ht = .088f - .036f * sstep(-.04f, -.28f, p.x) - .02f * sstep(.62f, .80f, p.y);
    float w = fabsf(p.z) - ht;
    float h = len(V(fmaxf(d2, 0), fmaxf(w, 0), 0)) + fminf(fmaxf(d2, w), 0) - .028f;
    h += .028f;  // 둥글린 만큼 다시 부풀림 (윤곽 유지)
    h = smax(h, -sph(V(p.x, p.y, fabsf(p.z)), V(-.105f, .600f, ht + .012f), .022f), .006f);          // 눈
    h = smax(h, -sph(V(p.x, p.y, fabsf(p.z)), V(-.255f, .445f, ht * .8f + .006f), .014f), .004f);     // 콧구멍
    h = smax(h, -rbox(V(p.x, p.y, fabsf(p.z)), V(-.235f, .402f, ht + .0f), V(.035f, .004f, .03f), .003f), .003f); // 입
    // 갈기 홈
    if (p.x > .02f && p.y > .22f) { float g = sinf((p.y - p.x * .7f) * 120.f); if (d2 > -.05f) h += .0035f * sstep(.3f, 1.f, g) * sstep(-.05f, -.01f, d2); }
    h = smax(h, .13f - p.y, .01f);
    d = smin(d, h, .02f);
  } break;
  }
  return d;
}

// ── 재질 ──
static float hash3(int x, int y, int z) { unsigned h = x * 374761393u + y * 668265263u + z * 2147483647u; h = (h ^ (h >> 13)) * 1274126177u; return (h ^ (h >> 16)) / 4294967296.f; }
static float vnoise(v3 p) {
  int ix = floorf(p.x), iy = floorf(p.y), iz = floorf(p.z); float fx = p.x - ix, fy = p.y - iy, fz = p.z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  float a = 0;
  for (int k = 0; k < 8; k++) { int dx = k & 1, dy = k >> 1 & 1, dz = k >> 2; a += hash3(ix + dx, iy + dy, iz + dz) * (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz); }
  return a;
}
static float fbm(v3 p) { float a = 0, w = .5f; for (int i = 0; i < 4; i++) { a += w * vnoise(p); p = mul(p, 2.03f); w *= .5f; } return a; }
static int DARK = 0;
static v3 albedo(v3 p) {
  float rr = hypotf(p.x, p.z);
  float ring = .5f + .5f * sinf(rr * 95 + fbm(mul(p, 9)) * 7 + p.y * 6);
  float streak = fbm(V(p.x * 40, p.y * 3, p.z * 40));
  if (!DARK) { // 회양목: 밝은 꿀색
    v3 a = V(.80f, .58f, .30f), b = V(.58f, .37f, .16f);
    float t = .22f * powf(ring, 3) + .30f * streak;
    return add(mul(a, 1 - t), mul(b, t));
  } else {      // 흑단: 거의 검은 갈색에 결이 살짝
    v3 a = V(.030f, .018f, .012f), b = V(.085f, .045f, .026f);
    float t = .55f * powf(ring, 4) + .4f * powf(streak, 2);
    return add(mul(a, 1 - t), mul(b, t));
  }
}

static v3 calcN(v3 p) {
  const float e = .0009f;
  v3 k1 = V(1, -1, -1), k2 = V(-1, -1, 1), k3 = V(-1, 1, -1), k4 = V(1, 1, 1);
  return norm(add(add(mul(k1, sdf(add(p, mul(k1, e)))), mul(k2, sdf(add(p, mul(k2, e))))), add(mul(k3, sdf(add(p, mul(k3, e)))), mul(k4, sdf(add(p, mul(k4, e)))))));
}
static float softshadow(v3 ro, v3 rd, float k) {
  float res = 1, t = .006f;
  for (int i = 0; i < 90 && t < 2.5f; i++) { float h = sdf(add(ro, mul(rd, t))); if (h < .0004f) return 0; res = fminf(res, k * h / t); t += clampf(h, .003f, .08f); }
  return clampf(res, 0, 1);
}
static float ao(v3 p, v3 n) {
  float o = 0, w = 1;
  for (int i = 1; i <= 6; i++) { float h = .012f * i; o += w * (h - sdf(add(p, mul(n, h)))); w *= .72f; }
  return clampf(1 - 5.5f * o, 0, 1);
}
static v3 env(v3 r) {   // 위쪽 밝은 하늘 + 왼쪽 위 창문 반사
  float t = clampf(r.y * .5f + .5f, 0, 1);
  v3 c = add(mul(V(.10f, .085f, .07f), 1 - t), mul(V(.95f, .93f, .90f), t * t));
  float win = sstep(.55f, .8f, dot(r, norm(V(-.55f, .7f, -.45f))));
  return add(c, mul(V(2.2f, 2.1f, 1.95f), win));
}
static float tonemap(float x) { x *= .95f; float a = 2.51f, b = .03f, c = 2.43f, d = .59f, e = .14f; return clampf((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1); }

int main(int argc, char **argv) {
  if (argc < 7) { fprintf(stderr, "usage\n"); return 1; }
  PIECE = argv[1][0]; DARK = argv[2][0] == 'b';
  int W = atoi(argv[3]), H = atoi(argv[4]), SS = atoi(argv[5]);
  float elev = (argc > 7 ? atof(argv[7]) : 34) * 3.14159265f / 180;
  // 단면 정의 (y, 반지름)
  prof_build(&PB, S(0, .335f, .012f, .352f, .030f, .352f, .040f, .336f, .052f, .318f, .062f, .322f, .072f, .300f, .085f, .262f, .098f, .246f, .108f, .232f, .118f, .236f, .126f, .216f), .004f);
  prof_build(&PP, S(.12f, .216f, .16f, .175f, .22f, .140f, .28f, .118f, .305f, .112f, .315f, .175f, .335f, .182f, .350f, .160f, .362f, .100f, .40f, .080f), .005f);
  prof_build(&PR, S(.12f, .225f, .20f, .205f, .30f, .190f, .40f, .184f, .455f, .186f, .470f, .232f, .490f, .240f, .505f, .226f), .005f);
  prof_build(&PRt, S(.500f, .226f, .515f, .240f, .70f, .236f, .705f, .0f), .003f);
  prof_build(&PNk, S(.12f, .225f, .15f, .200f, .175f, .176f, .19f, .19f, .205f, .195f, .215f, .14f), .004f);
  prof_build(&PBs, S(.12f, .216f, .20f, .170f, .30f, .132f, .40f, .108f, .460f, .100f, .475f, .168f, .495f, .174f, .510f, .150f, .522f, .118f, .535f, .132f, .545f, .108f), .004f);
  prof_build(&PBm, S(.540f, .100f, .575f, .126f, .615f, .138f, .665f, .128f, .715f, .098f, .760f, .052f, .785f, .012f, .79f, .0f), .006f);
  prof_build(&PQ, S(.12f, .226f, .20f, .190f, .32f, .150f, .45f, .118f, .560f, .105f, .600f, .102f, .612f, .176f, .632f, .182f, .650f, .150f, .662f, .118f, .674f, .132f, .686f, .112f), .004f);
  prof_build(&PQc, S(.680f, .110f, .730f, .135f, .790f, .172f, .860f, .195f, .87f, .0f), .006f);
  prof_build(&PK, S(.12f, .230f, .20f, .196f, .33f, .156f, .47f, .126f, .590f, .116f, .632f, .114f, .645f, .158f, .665f, .162f, .684f, .140f, .698f, .126f, .712f, .134f, .726f, .122f), .004f);
  prof_build(&PKc, S(.720f, .120f, .780f, .145f, .820f, .168f, .842f, .170f, .858f, .150f, .872f, .100f, .880f, .040f, .884f, .0f), .006f);
  if (PIECE == 'n') knight_build();
  // 카메라: 정사영, 앞쪽 위에서 elev 각도로 내려다봄
  v3 dir = V(0, -sinf(elev), cosf(elev)), right = V(1, 0, 0), up = V(0, cosf(elev), sinf(elev));
  float U0 = -.36f, U1 = .98f;   // 화면 세로 범위 (받침 중심 = 0)
  unsigned char *out = malloc(W * H * 4), *shd = malloc(W * H);
  v3 Lg = norm(V(-.30f, .92f, -.22f));
  v3 Lk = norm(V(-.55f, .78f, -.42f)), Lf = norm(V(.75f, .35f, -.55f)), Lr = norm(V(.25f, .55f, .85f));
  for (int py = 0; py < H; py++) for (int px = 0; px < W; px++) {
    v3 acc = V(0, 0, 0); float cov = 0, shad = 0;
    for (int sy = 0; sy < SS; sy++) for (int sx = 0; sx < SS; sx++) {
      float X = -.5f + (px + (sx + .5f) / SS) / W, Uu = U1 - (U1 - U0) * (py + (sy + .5f) / SS) / H;
      v3 ro = add(add(mul(right, X), mul(up, Uu)), mul(dir, -3.f));
      float t = 0; int hit = 0;
      // 경계 원기둥 밖은 건너뜀
      for (int i = 0; i < 260 && t < 6; i++) { float h = sdf(add(ro, mul(dir, t))); if (h < .00025f) { hit = 1; break; } t += h * .9f; }
      if (hit) {
        v3 p = add(ro, mul(dir, t)), n = calcN(p), vd = mul(dir, -1);
        v3 al = albedo(p);
        float felt = 1 - sstep(.008f, .016f, p.y);
        al = add(mul(al, 1 - felt), mul(V(.012f, .035f, .02f), felt));
        float o = ao(p, n);
        float sk = softshadow(add(p, mul(n, .002f)), Lk, DARK ? 10 : 6);
        if (!DARK) { sk = .45f + .55f * sk; o = .5f + .5f * o; }
        float dk = fmaxf(dot(n, Lk), 0), df = fmaxf(dot(n, Lf), 0), dr = fmaxf(dot(n, Lr), 0);
        float hemi = .5f + .5f * n.y;
        v3 col = mul(vmul(al, add(add(mul(V(1.25f, 1.15f, 1.0f), dk * sk), mul(V(.45f, .50f, .58f), df * (.6f + .4f * sk))), add(mul(V(.42f, .40f, .38f), hemi * o * (DARK ? 1.f : 1.25f)), mul(V(.10f, .08f, .06f), (1 - hemi) * o)))), 1.f);
        // 클리어코트 반사
        float cosv = fmaxf(dot(n, vd), 0), F = .04f + .96f * powf(1 - cosv, 5);
        v3 r = sub(mul(n, 2 * dot(n, vd)), vd);
        v3 hk = norm(add(Lk, vd));
        float spk = powf(fmaxf(dot(n, hk), 0), DARK ? 90 : 60) * sk * (1 - felt);
        float gloss = (DARK ? .9f : .55f) * (1 - felt) * sstep(.0f, .05f, p.y);
        col = add(col, mul(env(r), F * gloss * o * (DARK ? 1.0f : .7f)));
        col = add(col, mul(V(1.4f, 1.35f, 1.25f), spk * (DARK ? .55f : .35f)));
        col = add(col, mul(V(.55f, .6f, .7f), powf(dr, 3) * (1 - cosv) * (DARK ? .55f : .25f)));  // 뒤쪽 테두리 빛
        acc = add(acc, col); cov += 1;
      }
      {
        if (dir.y < 0) {
          float tg = -ro.y / dir.y; v3 g = add(ro, mul(dir, tg));
          float res = 1, tt = .004f;
          for (int i = 0; i < 200 && tt < 2.f; i++) { float h = sdf(add(g, mul(Lg, tt))); if (h < .0003f) { res = 0; break; } res = fminf(res, 3.5f * h / tt); tt += clampf(h * .7f, .002f, .03f); }
          float s1 = 1 - clampf(res, 0, 1);
          float occ = 0; for (int k = 1; k <= 5; k++) { float hh = .02f * k; occ += clampf((hh - sdf(add(g, V(0, hh, 0)))) / hh, 0, 1) / k; }
          occ = clampf(occ / 2.28f, 0, 1);
          float edge = sstep(0, .07f, fminf(fminf(X + .5f, .5f - X), fminf(Uu - U0, U1 - Uu)));
          shad += fmaxf(s1 * s1 * .40f, occ * .65f) * edge;
        }
      }
    }
    float n = SS * SS, a = cov / n;
    int o = (py * W + px) * 4;
    if (cov > 0) acc = mul(acc, 1.f / cov);
    out[o] = (unsigned char)(clampf(powf(tonemap(acc.x), 1 / 2.2f), 0, 1) * 255 + .5f);
    out[o + 1] = (unsigned char)(clampf(powf(tonemap(acc.y), 1 / 2.2f), 0, 1) * 255 + .5f);
    out[o + 2] = (unsigned char)(clampf(powf(tonemap(acc.z), 1 / 2.2f), 0, 1) * 255 + .5f);
    out[o + 3] = (unsigned char)(clampf(a, 0, 1) * 255 + .5f);
    shd[py * W + px] = (unsigned char)(clampf(shad / n, 0, 1) * 255 + .5f);
  }
  FILE *f = fopen(argv[6], "wb"); fwrite(out, 1, W * H * 4, f); fclose(f);
  char sp[512]; snprintf(sp, sizeof sp, "%s.sh", argv[6]); f = fopen(sp, "wb"); fwrite(shd, 1, W * H, f); fclose(f);
  return 0;
}

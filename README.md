# Redis Cache Aside Pattern 실습

> 『요즘 개발자를 위한 시스템 설계 수업』 학습 내용을 코드로 실습합니다.

---

## 실습 목적

- Redis를 이용한 **Cache Aside 패턴** 직접 구현
- Cache Hit / Cache Miss 동작을 눈으로 확인
- **TTL(Time To Live)** 을 통한 캐시 만료 체험
- Docker Compose로 API 서버 + Redis 멀티 컨테이너 환경 구성

---

## Cache Aside 패턴이란

캐시를 읽을 때 항상 캐시를 먼저 확인하고, 없을 때만 DB에서 조회한 뒤 캐시에 저장하는 패턴이다.

**읽기 흐름:**

1. 캐시(Redis)에서 데이터 조회
2. 있으면 → **Cache Hit** — 캐시에서 바로 응답
3. 없으면 → **Cache Miss** — DB에서 조회 후 캐시에 저장, 응답

**특징:**

- 실제로 읽힌 데이터만 캐시에 올라간다 (lazy loading)
- 캐시가 다운돼도 DB에서 조회하므로 장애 전파가 없다
- TTL을 설정해 데이터 정합성을 일정 수준 유지한다

---

## 아키텍처 구조

```mermaid
flowchart TD
    Client["🖥️ 클라이언트\n(curl / 브라우저)"]

    subgraph Docker["Docker Compose Network"]
        API["⚙️ Node.js Express API\n(포트 3000)"]
        Redis["🟥 Redis\n(포트 6379)\nTTL: 30초"]
        MockDB["🗄️ Mock DB\n(코드 내부 객체)"]
    end

    Client -- "GET /users/:id" --> API
    API -- "1. 캐시 조회" --> Redis
    Redis -- "2a. Cache Hit → 즉시 응답" --> API
    API -- "2b. Cache Miss → DB 조회" --> MockDB
    MockDB -- "3. 결과 반환" --> API
    API -- "4. Redis에 저장 (TTL 30초)" --> Redis
```

---

## 실행 방법

```bash
# 이미지 빌드 및 컨테이너 실행
docker compose up --build

# 백그라운드 실행
docker compose up --build -d

# 종료
docker compose down
```

---

## 테스트 방법

### Cache Miss → Cache Hit 확인

```bash
# 첫 번째 호출 (Cache Miss)
curl -s http://localhost:3000/users/1

# 두 번째 호출 (Cache Hit)
curl -s http://localhost:3000/users/1
```

### X-Cache 헤더로 확인

```bash
curl -s -D - http://localhost:3000/users/1 | grep -E "X-Cache|^\{"
```

### TTL 만료 확인

```bash
# 첫 번째 호출 (Miss)
curl -s http://localhost:3000/users/1

# 30초 대기 후
sleep 30

# 다시 Miss로 돌아옴
curl -s http://localhost:3000/users/1
```

---

## 실제 기대 결과

**첫 번째 호출 (Cache Miss)**
```json
{ "id": 1, "name": "Kim", "role": "Backend Engineer", "source": "db" }
```
```
X-Cache: MISS
```
```
Cache Miss - load from Mock DB [key: user:1]
```

**두 번째 호출 (Cache Hit)**
```json
{ "id": 1, "name": "Kim", "role": "Backend Engineer", "source": "cache" }
```
```
X-Cache: HIT
```
```
Cache Hit - load from Redis [key: user:1]
```

---

## TTL이 필요한 이유

캐시는 DB의 복사본이다. DB 데이터가 변경되면 캐시와 DB 사이에 **불일치(stale data)** 가 발생한다.

TTL을 설정하면:
- 일정 시간 후 캐시가 자동 만료되어 다음 요청 시 DB에서 최신 데이터를 다시 로드한다
- 수동으로 캐시를 삭제하지 않아도 데이터 정합성이 일정 수준 유지된다

단, TTL이 짧으면 캐시 효과가 줄고, 길면 stale data 위험이 커진다. 서비스 특성에 따라 적절한 TTL을 선택하는 것이 중요하다.

---

## 이번 실습에서 배운 점

**1. 캐시는 성능이 아니라 판단이다**
무작정 캐시를 적용하는 것이 아니라, 어떤 데이터를 캐시할지, TTL을 얼마로 설정할지, stale data를 어디까지 허용할지를 판단하는 것이 핵심이다.

**2. Cache Aside는 장애에 강하다**
Redis가 다운되더라도 DB에서 직접 조회하는 fallback이 자연스럽게 동작한다. 캐시를 인프라가 아닌 보조 레이어로 설계하는 것이 안전하다.

**3. source 필드와 X-Cache 헤더의 가치**
응답에 데이터 출처를 표시하는 것만으로도 디버깅과 모니터링이 훨씬 쉬워진다. 실제 운영에서도 캐시 hit ratio를 추적하는 것이 중요하다.

---

## 다음 개선 아이디어

**Cache Invalidation**
데이터 변경 시 캐시를 명시적으로 삭제하거나 갱신하는 전략 구현

**Write-Through / Write-Back 비교**
- Write-Through: 쓰기 시 캐시와 DB를 동시에 갱신
- Write-Back: 캐시에만 쓰고 나중에 DB에 반영

**Redis 장애 시 Fallback**
Redis 연결 실패 시에도 DB에서 정상 응답하도록 에러 핸들링 추가

**Cache Stampede 대응**
TTL 만료 순간 대량 요청이 동시에 DB로 쏠리는 문제를 Mutex Lock 또는 Probabilistic Early Expiration으로 대응

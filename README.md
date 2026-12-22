# OrderFlow

Full-stack **Order Management System** with **Producer and Consumer authentication** built with **React (Vite)**, **Java 21 / Spring Boot 3.5.16**, **Spring Security**, **Google OAuth 2.0**, **PostgreSQL**, and **Apache Kafka (KRaft via Docker)**.

## Architecture

```text
React Frontend (http://localhost:5173)
  ├── /login/producer, /signup/producer  ──► /producer/dashboard
  ├── /login/consumer, /signup/consumer  ──► /consumer/dashboard
  └── /complete-google-signup (first-time Google OAuth role selection)
         │  Vite Dev Proxy (/api, /orders, /oauth2, /login/oauth2)
         ▼
Spring Boot API + Spring Security (http://localhost:8080)
  ├── Auth, Sessions, BCrypt, CSRF, OAuth2 Client ──► PostgreSQL (users table)
  ├── Producer Endpoints (/orders/**)             ──► Kafka Producer ("orders")
  └── Consumer SSE Endpoint (/api/consumer/events)◄── Kafka Consumer ("orders")
```

## Project Structure

```text
order-management-system/
├── order-service/                          # Spring Boot 3.5.16 backend (Java 21, Maven)
│   ├── pom.xml
│   ├── .env.example                        # Environment variable template (no real secrets)
│   └── src/main/
│       ├── java/com/example/order_service/
│       │   ├── OrderServiceApplication.java
│       │   ├── Order.java
│       │   ├── OrderController.java        # PRODUCER-only order CRUD endpoints
│       │   ├── OrderProducer.java          # Kafka publisher ("orders" topic)
│       │   ├── config/
│       │   │   ├── SecurityConfig.java     # RBAC, sessions, CSRF, CORS, BCrypt, OAuth2
│       │   │   └── GlobalExceptionHandler.java
│       │   ├── controller/
│       │   │   ├── AuthController.java     # Register, login, logout, /me, Google role select
│       │   │   └── ConsumerController.java # CONSUMER-only SSE stream, history, status
│       │   ├── dto/
│       │   │   ├── RegisterRequest.java
│       │   │   ├── LoginRequest.java
│       │   │   ├── GoogleRoleSelectionRequest.java
│       │   │   ├── UserResponse.java
│       │   │   └── OrderEventDto.java
│       │   ├── entity/
│       │   │   ├── User.java
│       │   │   ├── Role.java
│       │   │   └── AuthProvider.java
│       │   ├── repository/
│       │   │   └── UserRepository.java
│       │   ├── security/
│       │   │   ├── CustomUserDetails.java
│       │   │   ├── CustomUserDetailsService.java
│       │   │   ├── OAuth2AuthenticationSuccessHandler.java
│       │   │   └── OAuth2AuthenticationFailureHandler.java
│       │   └── service/
│       │       ├── UserService.java
│       │       ├── OrderConsumer.java      # @KafkaListener on "orders"
│       │       └── OrderEventBroadcaster.java # Manages live SSE emitters
│       └── resources/
│           └── application.properties
└── order-frontend/                         # React 19 + Vite frontend
    ├── vite.config.js                      # Proxies backend routes to localhost:8080
    └── src/
        ├── App.jsx                         # Role-guarded client routing
        ├── index.css                       # Unified theme across auth & dashboards
        ├── lib/api.js                      # Credentials + CSRF-aware fetch helper
        ├── components/
        │   ├── AuthLayout.jsx
        │   ├── Icons.jsx
        │   └── PasswordField.jsx
        └── pages/
            ├── LandingPage.jsx             # Portal selector
            ├── LoginPage.jsx               # Producer & Consumer login pages
            ├── SignupPage.jsx              # One-time registration page
            ├── GoogleRoleSelectPage.jsx    # First-time Google role assignment
            ├── ProducerDashboard.jsx       # Order CRUD & Kafka publish dashboard
            ├── ConsumerDashboard.jsx       # Live SSE Kafka event dashboard
            └── AccessDeniedPage.jsx        # 403 unauthorized page
```

## API Endpoints

### Public Authentication Endpoints
| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/auth/csrf` | Initialize CSRF cookie & return token |
| `GET` | `/api/auth/config` | Return whether Google OAuth is configured |
| `GET` | `/api/auth/me` | Return current authenticated user (401 if signed out) |
| `POST` | `/api/auth/register` | Register a new Producer or Consumer (BCrypt hashed) |
| `POST` | `/api/auth/login` | Sign in with username/password and portal role check |
| `POST` | `/api/auth/logout` | Invalidate session and clear cookies |
| `POST` | `/api/auth/google/select-role` | Assign permanent role once after first Google sign-in |

### Producer-Only Endpoints (`ROLE_PRODUCER`)
| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/orders` | Retrieve all orders |
| `POST` | `/orders` | Create an order and publish an event to Kafka |
| `DELETE` | `/orders/{id}` | Delete an order by ID |
| `GET` | `/orders/kafka-status` | Verify live Kafka broker & topic status |

### Consumer-Only Endpoints (`ROLE_CONSUMER`)
| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/consumer/events` | Real-time Server-Sent Events (SSE) stream |
| `GET` | `/api/consumer/events/history` | Recent consumed events from topic `orders` |
| `GET` | `/api/consumer/status` | Consumer group status and message count |

## Prerequisites (Windows)

- Java 21 (JDK 21)
- Apache Maven (`mvn`)
- Node.js & npm
- Docker Desktop (for Apache Kafka)
- PostgreSQL (local install or Docker container)

## Getting Started (Windows PowerShell)

### 1. Start PostgreSQL and Create the Database

Create a database named `orderflow_db`:

```powershell
# Option A: Using Docker
docker run -d --name orderflow-postgres `
  -e POSTGRES_DB=orderflow_db `
  -e POSTGRES_USER=postgres `
  -e POSTGRES_PASSWORD=your_strong_password `
  -p 5432:5432 `
  postgres:16

# Option B: Local PostgreSQL (run in psql)
# CREATE DATABASE orderflow_db;
```

Hibernate (`spring.jpa.hibernate.ddl-auto=update`) automatically creates the `users` table on startup.

### 2. Start Apache Kafka (Docker Desktop, KRaft mode)

```powershell
docker run -d --name kafka `
  -p 9092:9092 `
  -e KAFKA_NODE_ID=1 `
  -e KAFKA_PROCESS_ROLES=broker,controller `
  -e KAFKA_LISTENERS=PLAINTEXT://:9092,CONTROLLER://:9093 `
  -e KAFKA_ADVERTISED_LISTENERS=PLAINTEXT://localhost:9092 `
  -e KAFKA_CONTROLLER_LISTENER_NAMES=CONTROLLER `
  -e KAFKA_LISTENER_SECURITY_PROTOCOL_MAP=CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT `
  -e KAFKA_CONTROLLER_QUORUM_VOTERS=1@localhost:9093 `
  -e KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR=1 `
  -e KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR=1 `
  -e KAFKA_TRANSACTION_STATE_LOG_MIN_ISR=1 `
  -e KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS=0 `
  apache/kafka:latest

# Create the "orders" topic (run once)
docker exec kafka /opt/kafka/bin/kafka-topics.sh --create --topic orders --bootstrap-server localhost:9092 --partitions 1 --replication-factor 1
```

### 3. Configure Google OAuth 2.0 Credentials (Optional for local password testing)

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Go to **APIs & Services -> OAuth consent screen**, choose **External**, fill in app name (`OrderFlow`) and email, and add your Google email as a Test User.
3. Go to **APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**.
4. Choose **Web application**:
   - **Authorized JavaScript origins:** `http://localhost:5173` and `http://localhost:8080`
   - **Authorized redirect URI:** `http://localhost:8080/login/oauth2/code/google`
5. Copy the generated **Client ID** and **Client Secret**. Never commit them to Git.

### 4. Set Environment Variables and Start Spring Boot

Open PowerShell in `order-service`:

```powershell
cd order-service

$env:DB_URL="jdbc:postgresql://localhost:5432/orderflow_db"
$env:DB_USERNAME="postgres"
$env:DB_PASSWORD="your_strong_password"

# Optional until you configure Google Cloud Console:
$env:GOOGLE_CLIENT_ID="your-google-client-id.apps.googleusercontent.com"
$env:GOOGLE_CLIENT_SECRET="your-google-client-secret"

mvn spring-boot:run
```

Backend runs at `http://localhost:8080`.

### 5. Start the React Frontend

Open a second PowerShell window in `order-frontend`:

```powershell
cd order-frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

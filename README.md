# OrderFlow

Full-stack **Order Management System** built with **React (Vite)**, **Java 21 / Spring Boot**, and **Apache Kafka (KRaft via Docker)**.

## Architecture

```text
React Frontend (localhost:5173)
        │  HTTP / JSON (Fetch API)
        ▼
Spring Boot REST API (localhost:8080)
        │  KafkaTemplate<String, String>
        ▼
Apache Kafka Topic: orders (localhost:9092, Docker KRaft)
        │
        ▼
Kafka Console Consumer (CLI verification)
```

## Project Structure

```text
order-service/
├── order-service/                  # Spring Boot backend (Java 21, Maven)
│   ├── pom.xml
│   └── src/main/
│       ├── java/com/example/order_service/
│       │   ├── OrderServiceApplication.java
│       │   ├── Order.java
│       │   ├── OrderController.java
│       │   └── OrderProducer.java
│       └── resources/
│           └── application.properties
├── order-frontend/                 # React + Vite dashboard
│   ├── package.json
│   ├── vite.config.js
│   ├── index.html
│   └── src/
│       ├── App.jsx
│       ├── index.css
│       └── main.jsx
├── .gitignore
└── README.md
```

## REST API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/orders` | Retrieve all orders |
| `POST` | `/orders` | Create an order and publish an event to Kafka |
| `DELETE` | `/orders/{id}` | Delete an order by ID |
| `GET` | `/orders/kafka-status` | Verify live Kafka broker & topic status |

Kafka event format published to the `orders` topic:

```text
New Order: ID=4, Product=Monitor, Quantity=1
```

## Getting Started (Windows PowerShell)

### 1. Start Apache Kafka (Docker Desktop, KRaft mode)

```powershell
# Start Kafka container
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

# Check container status
docker ps --filter "name=kafka"

# Create the "orders" topic (run once)
docker exec kafka /opt/kafka/bin/kafka-topics.sh --create --topic orders --bootstrap-server localhost:9092 --partitions 1 --replication-factor 1

# Watch published order events
docker exec -it kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic orders --from-beginning
```

### 2. Start the Spring Boot Backend

```powershell
cd order-service
mvn spring-boot:run
```

Runs at `http://localhost:8080`. Initialized with 3 sample orders in memory (`Laptop`, `Keyboard`, `Mouse`).

### 3. Start the React Frontend

```powershell
cd order-frontend
npm install
npm run dev
```

Runs at `http://localhost:5173`.

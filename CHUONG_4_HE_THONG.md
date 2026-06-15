# Chương 4. Xây dựng và triển khai hệ thống

Chương này trình bày quá trình xây dựng hệ thống phát hiện tin giả đa phương thức từ giao diện người dùng, API backend, mô-đun suy luận mô hình đến Chrome Extension và cơ chế triển khai bằng Docker. Nội dung được viết theo hướng có thể chèn trực tiếp vào đồ án tốt nghiệp và có sẵn vị trí đặt ảnh minh họa, caption ảnh, cũng như gợi ý các ảnh cần chụp từ hệ thống thực tế.

---

## 4.1. Tổng quan hệ thống

Hệ thống được thiết kế theo kiến trúc ba lớp gồm giao diện người dùng, tầng xử lý nghiệp vụ và tầng lưu trữ dữ liệu. Người dùng có thể tương tác với hệ thống qua website hoặc qua Chrome Extension. Dữ liệu đầu vào được gửi đến backend FastAPI để tiền xử lý, sau đó mô hình AI thực hiện suy luận trên văn bản và hình ảnh. Kết quả dự đoán được trả về cho người dùng dưới dạng nhãn REAL/FAKE, độ tin cậy và các thông tin giải thích bổ sung.

Hệ thống gồm các thành phần chính:

- Frontend web được xây dựng bằng React + Vite.
- Backend API được xây dựng bằng FastAPI.
- Mô hình phát hiện tin giả đa phương thức gồm nhánh văn bản PhoBERT và nhánh hình ảnh ResNet-18.
- Cơ sở dữ liệu PostgreSQL để lưu bài viết và lịch sử dự đoán.
- Chrome Extension để lấy nội dung từ trang web và gửi trực tiếp đến hệ thống phân tích.
- Docker để đóng gói và triển khai toàn bộ hệ thống.

### Hình 4.1. Sơ đồ kiến trúc tổng thể của hệ thống

```mermaid
flowchart LR
	FE[React Frontend] -->|HTTP| API[FastAPI Backend]
	EXT[Chrome Extension] -->|HTTP| API
	API -->|call| P[Predictor]
	P --> M[MultiModel]
	P --> FC[Fact-check Helpers]
	API --> DB[(PostgreSQL)]
	API --> UP[uploads/]

	subgraph MultiModel
		TXT[PhoBERT Text Branch]
		IMG[ResNet18 Image Branch]
		META[Metadata MLP]
		FUSE[Gated Fusion + LayerNorm]
		CLS[REAL/FAKE Classifier]
		TXT --> FUSE
		IMG --> FUSE
		META --> FUSE
		FUSE --> CLS
	end
```

Gợi ý ảnh cần chụp:

- Sơ đồ kiến trúc trong [ARCHITECTURE.md](ARCHITECTURE.md).
- Hoặc ảnh chụp màn hình sơ đồ kiến trúc đã vẽ lại trong Word/PowerPoint.

Caption đề xuất: **Hình 4.1. Kiến trúc tổng thể của hệ thống phát hiện tin giả đa phương thức**

---

## 4.2. Xây dựng backend và mô hình suy luận

Backend được cài đặt bằng FastAPI, đóng vai trò trung tâm nhận request từ website và Chrome Extension. Lớp backend thực hiện các nhiệm vụ chính sau:

- Nhận dữ liệu bài viết gồm tiêu đề, nội dung, ảnh và metadata.
- Kiểm tra hợp lệ dữ liệu đầu vào.
- Gọi mô-đun dự đoán để tiền xử lý văn bản và ảnh.
- Nạp checkpoint mô hình đã huấn luyện.
- Trả kết quả dự đoán về frontend dưới dạng JSON.

Trong repo hiện tại, các chức năng quan trọng nằm ở các file như [backend/app.py](backend/app.py), [backend/predictor.py](backend/predictor.py), [backend/model.py](backend/model.py) và [backend/database.py](backend/database.py).

### 4.2.1. Thiết kế API dự đoán

API dự đoán cho phép người dùng gửi nội dung bài viết để hệ thống xác định khả năng là tin thật hay tin giả. Luồng xử lý tổng quát như sau:

1. Client gửi request đến endpoint `/predict`.
2. Backend kiểm tra trường bắt buộc như `title` và `content`.
3. Predictor chuẩn hóa dữ liệu, trích xuất đặc trưng và xử lý ảnh nếu có.
4. Mô hình đa phương thức tạo đầu ra dự đoán.
5. Backend trả về nhãn, độ tin cậy và dữ liệu giải thích.

### Hình 4.2. API docs hoặc màn hình kiểm tra endpoint `/predict`

```mermaid
sequenceDiagram
	participant Client
	participant Swagger as SwaggerUI
	participant API as FastAPI
	participant Predictor
	Client->>Swagger: Fill request body (title, content, image_url, metadata)
	Swagger->>API: POST /predict
	API->>Predictor: validate & preprocess
	Predictor->>API: prediction JSON
	API-->>Swagger: response JSON (label, confidence, explanation)
	Swagger-->>Client: show response
```

Gợi ý ảnh cần chụp:

- Màn hình Swagger UI tại `http://localhost:8000/docs`.
- Request mẫu của endpoint `/predict` và response JSON.

Caption đề xuất: **Hình 4.2. Giao diện kiểm thử API dự đoán trên FastAPI**

### 4.2.2. Mô hình đa phương thức

Mô hình được xây dựng theo hướng kết hợp nhiều nguồn thông tin để tăng độ chính xác. Cụ thể:

- Nhánh văn bản sử dụng PhoBERT để biểu diễn ngữ nghĩa của tiêu đề và nội dung bài viết.
- Nhánh hình ảnh sử dụng ResNet-18 để trích xuất đặc trưng thị giác.
- Các đặc trưng đầu ra được hợp nhất bằng cơ chế fusion trước khi đi qua bộ phân loại cuối cùng.

Thiết kế này cho phép hệ thống tận dụng đồng thời ngữ cảnh ngôn ngữ và dấu hiệu hình ảnh, phù hợp với bài toán tin giả trên mạng xã hội tiếng Việt.

### Hình 4.3. Minh họa pipeline xử lý dữ liệu và mô hình AI

```mermaid
flowchart TB
	subgraph Ingest
		A[title, content, image_url, metadata]
	end
	A --> TXT[Text Tokenization → PhoBERT]
	A --> IMG[Image Resize/Crop → ResNet-18]
	A --> META[Extract metadata features]
	TXT -->|text features| FUSE
	IMG -->|image features| FUSE
	META -->|meta features| FUSE
	FUSE[Gated Fusion + LayerNorm] --> CLS[Classifier → REAL/FAKE]
	CLS --> OUT[Output: label, confidence, gate_weights]
```

Gợi ý ảnh cần chụp:

- Sơ đồ pipeline trong notebook huấn luyện hoặc sơ đồ vẽ lại từ mô hình.
- Ảnh minh họa luồng text branch, image branch và fusion branch.

Caption đề xuất: **Hình 4.3. Pipeline xử lý và suy luận của mô hình đa phương thức**

### 4.2.3. Cơ sở dữ liệu và lưu lịch sử dự đoán

Hệ thống sử dụng PostgreSQL để lưu các bài viết đã import, thông tin ảnh đính kèm và lịch sử dự đoán. Điều này giúp người dùng có thể tra cứu lại dữ liệu, thống kê tần suất dự đoán và theo dõi hoạt động của hệ thống.

### Hình 4.4. Cấu trúc bảng dữ liệu hoặc màn hình dữ liệu trong database

```mermaid
erDiagram
		POSTS {
			bigint id PK
			text title
			text content
			text image_url
			timestamp published_at
			jsonb metadata
		}
		PREDICTIONS {
			bigint id PK
			bigint post_id FK
			text label
			float confidence
			jsonb details
			timestamp created_at
		}
		POSTS ||--o{ PREDICTIONS : has
```

Gợi ý ảnh cần chụp:

- Ảnh chụp bảng `posts` và `predictions` trong PostgreSQL.
- Hoặc sơ đồ ERD đơn giản minh họa mối quan hệ dữ liệu.

Caption đề xuất: **Hình 4.4. Cấu trúc lưu trữ dữ liệu bài viết và lịch sử dự đoán**

---

## 4.3. Xây dựng giao diện web

Giao diện web được phát triển bằng React nhằm cung cấp một môi trường trực quan để người dùng theo dõi danh sách bài viết, xem chi tiết kết quả phân tích và tra cứu các bài viết gần đây. Frontend giao tiếp với backend thông qua các API được định nghĩa sẵn và hiển thị dữ liệu theo dạng feed giống một mạng xã hội mô phỏng.

Các thành phần giao diện nổi bật gồm:

- Thanh điều hướng và khu vực tìm kiếm.
- Danh sách bài viết hiển thị theo dạng feed.
- Thẻ bài viết thể hiện nội dung, ảnh và nhãn dự đoán.
- Các khối thống kê và trạng thái tải dữ liệu.

### Hình 4.5. Trang chủ website khi hiển thị danh sách bài viết

**[CHÈN ẢNH TẠI ĐÂY]**

Gợi ý ảnh cần chụp:

- Ảnh chụp màn hình trang chủ frontend đang chạy.
- Nên chụp lúc feed đã tải dữ liệu thật hoặc dữ liệu mẫu.

Caption đề xuất: **Hình 4.5. Giao diện trang chủ của hệ thống trên web**

### Hình 4.6. Màn hình chi tiết kết quả dự đoán trên web

**[CHÈN ẢNH TẠI ĐÂY]**

Gợi ý ảnh cần chụp:

- Card kết quả dự đoán với nhãn REAL/FAKE.
- Khu vực hiển thị độ tin cậy, giải thích hoặc thống kê.

Caption đề xuất: **Hình 4.6. Kết quả phân tích tin giả trên giao diện web**

### Hình 4.7. Màn hình tìm kiếm hoặc xem bài viết trên web

**[CHÈN ẢNH TẠI ĐÂY]**

Gợi ý ảnh cần chụp:

- Trạng thái tìm kiếm bài viết theo từ khóa.
- Khu vực lọc latest/trending nếu có.

Caption đề xuất: **Hình 4.7. Chức năng tìm kiếm và tra cứu bài viết trên web**

---

## 4.4. Xây dựng Chrome Extension

Chrome Extension được phát triển để người dùng có thể phân tích nhanh nội dung bài viết ngay trên trang web đang xem, thay vì sao chép thủ công sang hệ thống. Extension có khả năng lấy tiêu đề, nội dung và đường dẫn hình ảnh từ trang hiện tại, sau đó gửi dữ liệu đến backend để dự đoán.

Quy trình hoạt động của extension gồm:

1. Người dùng mở một bài viết trên trình duyệt.
2. Extension trích xuất thông tin hiển thị trên trang.
3. Dữ liệu được gửi về backend `/predict`.
4. Kết quả được hiển thị ngay trong popup của extension.

### Hình 4.8. Giao diện popup của Chrome Extension trước khi phân tích

**[CHÈN ẢNH TẠI ĐÂY]**

Gợi ý ảnh cần chụp:

- Popup extension ở trạng thái ban đầu.
- Nút phân tích, ô hiển thị trạng thái chờ.

Caption đề xuất: **Hình 4.8. Giao diện ban đầu của Chrome Extension**

### Hình 4.9. Chrome Extension đang trích xuất nội dung bài viết

**[CHÈN ẢNH TẠI ĐÂY]**

Gợi ý ảnh cần chụp:

- Popup hoặc log thể hiện đã lấy được tiêu đề, nội dung, ảnh.
- Có thể chụp trạng thái loading hoặc processing.

Caption đề xuất: **Hình 4.9. Quá trình trích xuất dữ liệu từ trang web**

### Hình 4.10. Kết quả dự đoán hiển thị trong Chrome Extension

**[CHÈN ẢNH TẠI ĐÂY]**

Gợi ý ảnh cần chụp:

- Popup hiển thị nhãn REAL/FAKE và độ tin cậy.
- Nếu có, chụp luôn phần giải thích ngắn hoặc cảnh báo.

Caption đề xuất: **Hình 4.10. Kết quả phát hiện tin giả trên Chrome Extension**

### Hình 4.11. Luồng hoạt động giữa extension, backend và mô hình

```mermaid
sequenceDiagram
	participant User
	participant Ext as Chrome Extension
	participant API as FastAPI
	participant Predictor
	participant Model as MultiModel
	User->>Ext: Click Analyze
	Ext->>API: POST /predict {title, content, image_url}
	API->>Predictor: normalize, fetch image
	Predictor->>Model: run multimodal inference
	Model-->>Predictor: logits, gate_weights
	Predictor-->>API: formatted response
	API-->>Ext: show label & confidence
	Ext-->>User: display result
```

Gợi ý ảnh cần chụp:

- Sơ đồ trình tự đơn giản minh họa: Chrome Extension → FastAPI → Predictor → Model → Response.
- Có thể dùng sơ đồ vẽ trong PowerPoint hoặc Mermaid render ra ảnh.

Caption đề xuất: **Hình 4.11. Luồng xử lý của Chrome Extension khi phân tích bài viết**

---

## 4.5. Triển khai hệ thống bằng Docker

Để đảm bảo tính nhất quán giữa môi trường phát triển và môi trường chạy thực tế, toàn bộ hệ thống được đóng gói bằng Docker. Cách triển khai này giúp khởi động đồng thời backend, frontend và cơ sở dữ liệu chỉ bằng một lệnh duy nhất.

Docker Compose chịu trách nhiệm kết nối các service và tạo điều kiện cho việc kiểm thử toàn bộ hệ thống trong một môi trường thống nhất.

### Hình 4.12. Hệ thống sau khi khởi chạy bằng Docker Compose

```mermaid
flowchart LR
	subgraph DockerCompose
		FEc[frontend:dev server]
		BEc[backend]
		DBc[postgres]
	end
	FEc -->|HTTP| BEc
	BEc -->|DB Conn| DBc
	BEc -->|serves| UP[uploads volume]
```

Gợi ý ảnh cần chụp:

- Terminal `docker compose up --build` chạy thành công.
- `docker compose ps` cho thấy các container đang hoạt động.

Caption đề xuất: **Hình 4.12. Hệ thống được triển khai thành công bằng Docker Compose**

### Hình 4.13. Kết quả kiểm thử hệ thống sau triển khai

**[CHÈN ẢNH TẠI ĐÂY]**

Gợi ý ảnh cần chụp:

- Màn hình `curl /health` hoặc `curl /predict` trả về dữ liệu hợp lệ.
- Có thể chụp trang `http://localhost:8000/docs` hoặc log backend ổn định.

Caption đề xuất: **Hình 4.13. Kiểm thử chức năng của hệ thống sau triển khai**

---

## 4.6. Tổng kết chương

Trong chương này, hệ thống phát hiện tin giả đa phương thức đã được xây dựng từ mô hình AI, backend API, giao diện web, Chrome Extension đến quá trình triển khai bằng Docker. Các thành phần được kết nối thống nhất để người dùng có thể phân tích nội dung nhanh chóng trên nhiều giao diện khác nhau.

Phần trình bày ở chương này là nền tảng cho chương tiếp theo về thực nghiệm và đánh giá mô hình, nơi hiệu quả của hệ thống sẽ được kiểm chứng bằng các chỉ số định lượng và so sánh thực nghiệm.

---

## Danh sách ảnh cần chụp đề xuất

Nếu Phú muốn chụp ảnh đầy đủ cho Chương 4, nên chuẩn bị tối thiểu các ảnh sau:

1. Sơ đồ kiến trúc tổng thể của hệ thống.
2. Màn hình Swagger UI của backend.
3. Ảnh pipeline mô hình văn bản - hình ảnh - fusion.
4. Ảnh cơ sở dữ liệu hoặc ERD.
5. Trang chủ website hiển thị feed bài viết.
6. Trang web hiển thị kết quả dự đoán.
7. Popup Chrome Extension ở trạng thái ban đầu.
8. Chrome Extension khi đang xử lý dữ liệu.
9. Chrome Extension hiển thị kết quả dự đoán.
10. Màn hình Docker Compose chạy toàn hệ thống.

Nếu Phú muốn, mình có thể viết tiếp cho Phú một bản **Chương 4 hoàn chỉnh theo văn phong đồ án**, tức là chỉnh lại câu chữ mượt hơn để dán thẳng vào Word, hoặc mình có thể tách riêng thành file **.md chuẩn có ảnh dạng `![caption](...)`** để Phú thay ảnh sau.

Создание сертификата

openssl req -x509 -newkey rsa:4096 -keyout key.pem -out cert.pem -days 365 -nodes -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:192.168.."

winget install openssl

$env:PATH += ";C:\Program Files\OpenSSL-Win64\bin"

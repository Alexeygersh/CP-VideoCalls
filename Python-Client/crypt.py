import json
import base64

# XOR шифрование (как в JS клиенте)
def xor_crypt(data, key):
    result = ''
    for i in range(len(data)):
        result += chr(ord(data[i]) ^ ord(key[i % len(key)]))
    return result


def encrypt_data(data):
    json_data = json.dumps(data)
    encrypted = xor_crypt(json_data, "webRTCcallKey")
    return base64.b64encode(encrypted.encode()).decode()


def decrypt_data(encrypted_data):
    decoded = base64.b64decode(encrypted_data).decode()
    decrypted = xor_crypt(decoded, "webRTCcallKey")
    return json.loads(decrypted)

const ENCRYPTION_KEY = "webRTCcallKey";

export function xorCrypt(data, key) {
  if (!data || !key) return data;
  let result = '';
  for (let i = 0; i < data.length; i++) {
    result += String.fromCharCode(data.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  }
  return result;
}

export function encryptData(data) {
  try {
    const jsonData = JSON.stringify(data);
    const encrypted = xorCrypt(jsonData, ENCRYPTION_KEY);
    return btoa(encrypted);
  } catch (e) {
    console.error("Encryption error:", e);
    return null;
  }
}

export function decryptData(encryptedData) {
  try {
    const decoded = atob(encryptedData);
    const decrypted = xorCrypt(decoded, ENCRYPTION_KEY);
    return JSON.parse(decrypted);
  } catch (e) {
    console.error("Decryption error:", e);
    return null;
  }
}
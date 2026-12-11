const DATABASE = 'codecollab-chat-images'
const IMAGE_STORE = 'images'
export const IMAGE_HISTORY_LIMIT = 100

const imageTypes = {
  apng: 'image/apng',
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  ico: 'image/x-icon',
  jfif: 'image/jpeg',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jxl: 'image/jxl',
  png: 'image/png',
  svg: 'image/svg+xml',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
}

export function imageType({ name, type }) {
  if (typeof type === 'string' && /^image\/[a-z0-9][a-z0-9.+-]{0,63}$/i.test(type)) return type
  const extension = name?.split('.').pop()?.toLowerCase()
  return Object.hasOwn(imageTypes, extension) ? imageTypes[extension] : ''
}

export function attachmentBytes(data) {
  return Uint8Array.from(atob(data), char => char.charCodeAt(0))
}

function roomImageKey(userId, roomId) {
  return `cc_room_images:${userId}:${roomId}`
}

export function readRoomImages(userId, roomId) {
  try {
    const images = JSON.parse(localStorage.getItem(roomImageKey(userId, roomId)))
    return Array.isArray(images) ? images : []
  } catch {
    return []
  }
}

export function rememberRoomImage(userId, roomId, { id, username, timestamp, isMe, attachment }) {
  const { name, type } = attachment
  const entry = { id, username, timestamp, isMe, type: 'chat', attachment: { name, type } }
  try {
    const recent = readRoomImages(userId, roomId).slice(1 - IMAGE_HISTORY_LIMIT)
    localStorage.setItem(roomImageKey(userId, roomId), JSON.stringify([...recent, entry]))
  } catch {
    // Storage restrictions should not interrupt live chat.
  }
}

let pendingDatabase
function openImageDatabase() {
  if (!pendingDatabase) {
    pendingDatabase = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(IMAGE_STORE)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const database = request.result
        database.onversionchange = () => {
          database.close()
          pendingDatabase = null
        }
        resolve(database)
      }
    }).catch(error => {
      pendingDatabase = null
      throw error
    })
  }
  return pendingDatabase
}

export async function cacheRoomImage(id, blob) {
  try {
    const database = await openImageDatabase()
    const store = database.transaction(IMAGE_STORE, 'readwrite').objectStore(IMAGE_STORE)
    store.put(blob, id)
    const keys = store.getAllKeys()
    keys.onsuccess = () => {
      const overflow = keys.result.length - IMAGE_HISTORY_LIMIT
      if (overflow > 0) {
        for (const key of keys.result.slice(0, overflow)) store.delete(key)
      }
    }
  } catch {
    // The in-memory image remains available for this session.
  }
}

export async function loadRoomImage(id) {
  try {
    const database = await openImageDatabase()
    return await new Promise((resolve, reject) => {
      const request = database.transaction(IMAGE_STORE).objectStore(IMAGE_STORE).get(id)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } catch {
    return undefined
  }
}

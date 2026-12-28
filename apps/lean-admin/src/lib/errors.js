export const errorText = (err, fallback) => err.response?.data?.detail || fallback
export const errorCode = (err) => err.response?.data?.code

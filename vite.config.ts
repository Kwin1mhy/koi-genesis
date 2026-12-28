import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// รวมทุกอย่างเป็น index.html ไฟล์เดียว เปิดได้เลยแม้ไม่มีเซิร์ฟเวอร์
export default defineConfig({ plugins: [react(), viteSingleFile()], build: { target: 'es2022' } });

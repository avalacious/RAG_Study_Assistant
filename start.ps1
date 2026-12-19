# Start FastAPI Backend in its own PowerShell window
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd 'D:\RAG_Study_Assistant'; .\venv\Scripts\Activate.ps1; uvicorn api:app --reload"

# Start Next.js Frontend in its own PowerShell window
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd 'D:\RAG_Study_Assistant\frontend'; npm run dev"

# Wait 4 seconds for Next.js to boot up, then open the app in your browser
Start-Sleep -Seconds 4
Start-Process "http://localhost:3000"
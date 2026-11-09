import os
import zipfile

def create_platform_zip():
    source_dir = r"C:\Users\Bhavyashree\Desktop\CrossGuard-SOC-Platform"
    zip_path = r"C:\Users\Bhavyashree\Desktop\CrossGuard-SOC-Platform.zip"
    
    exclude_dirs = {"node_modules", ".git", ".gemini", "dist", "__pycache__"}
    exclude_files = {".DS_Store", "package-lock.json.bak"}
    
    print(f"Creating ZIP archive from: {source_dir}")
    print(f"Destination: {zip_path}")
    
    total_files = 0
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(source_dir):
            # Prune excluded directories
            dirs[:] = [d for d in dirs if d not in exclude_dirs]
            
            for f in files:
                if f in exclude_files:
                    continue
                full_path = os.path.join(root, f)
                rel_path = os.path.relpath(full_path, source_dir)
                zf.write(full_path, rel_path)
                total_files += 1
                
    size_mb = os.path.getsize(zip_path) / (1024 * 1024)
    print(f"SUCCESS: Archived {total_files} files into {zip_path} ({size_mb:.2f} MB)")

if __name__ == "__main__":
    create_platform_zip()

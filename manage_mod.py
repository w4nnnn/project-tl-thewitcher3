import os
import shutil
import sys

# Konfigurasi Path
LOCAL_BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ENCODED_OUTPUT_DIR = os.path.join(LOCAL_BASE_DIR, 'encoded_output')
BACKUP_DIR = os.path.join(LOCAL_BASE_DIR, 'original_backup')
PATH_LIST_FILE = os.path.join(LOCAL_BASE_DIR, 'path-w3string.txt')

def load_game_paths():
    """Membaca daftar path file game dari path-w3string.txt"""
    paths = []
    if not os.path.exists(PATH_LIST_FILE):
        print(f"Error: File {PATH_LIST_FILE} tidak ditemukan.")
        return []
    
    with open(PATH_LIST_FILE, 'r') as f:
        for line in f:
            # Hapus tanda kutip dan whitespace
            clean_path = line.strip().strip('"')
            if clean_path:
                paths.append(clean_path)
    return paths

def get_relative_path_key(full_path):
    """
    Mengekstrak bagian path relatif yang relevan untuk pencocokan.
    Contoh: "E:\...\content\content0\en.w3strings" -> "content\content0"
    Contoh: "E:\...\dlc\ep1\content\en.w3strings" -> "dlc\ep1\content"
    """
    # Normalisasi path separator
    full_path = os.path.normpath(full_path)
    parts = full_path.split(os.sep)
    
    # Mencari pola 'content' atau 'dlc'
    try:
        if 'content' in parts:
            idx = parts.index('content')
            # Handle dlc/xxx/content vs content/xxx
            if idx > 0 and parts[idx-1] == 'dlc': # dlc/xxx/content
                 return os.path.join(*parts[idx-2:-1]) # dlc\ep1\content
            elif idx > 0 and parts[idx-1] == 'The Witcher 3': # root content
                 return os.path.join(*parts[idx:-1]) # content\content0
            else:
                 # Fallback logic: ambil dari folder 'The Witcher 3' ke bawah sampai nama file
                 try:
                     tw3_idx = parts.index('The Witcher 3')
                     return os.path.join(*parts[tw3_idx+1:-1])
                 except ValueError:
                     pass
    except ValueError:
        pass
    
    # Simple logic based on known structure if above fails
    # content/contentX
    # dlc/dlcX/content
    
    # Let's try to match with what we have in encoded_output
    # encoded_output structure: content/content0/... or dlc/ep1/content/...
    
    # Kita cari substring yang cocok dengan folder yang ada di encoded_output
    for root, dirs, files in os.walk(ENCODED_OUTPUT_DIR):
        rel_root = os.path.relpath(root, ENCODED_OUTPUT_DIR)
        if rel_root == '.': continue
        
        # Cek apakah full_path game mengandung relative path ini
        if full_path.endswith(os.path.join(rel_root, "en.w3strings")):
            return rel_root
            
    return None

def backup_files(game_paths):
    print("\n[ BACKUP PROCESS ]")
    if not os.path.exists(BACKUP_DIR):
        os.makedirs(BACKUP_DIR)
        print(f"Membuat folder backup: {BACKUP_DIR}")

    success_count = 0
    for game_path in game_paths:
        if not os.path.exists(game_path):
            print(f"Warning: File game tidak ditemukan: {game_path}")
            continue

        # Tentukan lokasi backup dengan mempertahankan struktur
        # Kita gunakan relative path key untuk struktur backup agar rapi
        rel_key = get_relative_path_key(game_path)
        if not rel_key:
             # Fallback: gunakan hash atau nama file unik jika struktur tidak dikenali
             continue
             
        backup_path = os.path.join(BACKUP_DIR, rel_key, "en.w3strings")
        backup_subdir = os.path.dirname(backup_path)
        
        if not os.path.exists(backup_subdir):
            os.makedirs(backup_subdir)

        if not os.path.exists(backup_path):
            shutil.copy2(game_path, backup_path)
            print(f"Backup: {rel_key} -> OK")
            success_count += 1
        else:
            print(f"Skip: Backup sudah ada untuk {rel_key}")

    print(f"Backup selesai. {success_count} file baru dibackup.")

def install_mod(game_paths):
    print("\n[ INSTALL MOD ]")
    installed_count = 0
    
    # Pastikan backup sudah ada sebelum install
    backup_files(game_paths) 
    print("-" * 30)

    for game_path in game_paths:
        rel_key = get_relative_path_key(game_path)
        if not rel_key:
            print(f"Skipping unknown path format: {game_path}")
            continue
            
        # Cari file mod yang sesuai di encoded_output
        mod_file = os.path.join(ENCODED_OUTPUT_DIR, rel_key, "en.w3strings")
        
        if os.path.exists(mod_file):
            try:
                print(f"Installing to: {game_path}")
                shutil.copy2(mod_file, game_path)
                installed_count += 1
            except Exception as e:
                print(f"ERROR installing {rel_key}: {e}")
        else:
            # print(f"Mod file not found for: {rel_key}")
            pass

    print(f"Instalasi selesai. {installed_count} file mod terinstall.")

def restore_original(game_paths):
    print("\n[ RESTORE ORIGINAL ]")
    restored_count = 0
    
    for game_path in game_paths:
        rel_key = get_relative_path_key(game_path)
        if not rel_key:
            continue
            
        backup_file = os.path.join(BACKUP_DIR, rel_key, "en.w3strings")
        
        if os.path.exists(backup_file):
            try:
                print(f"Restoring: {game_path}")
                shutil.copy2(backup_file, game_path)
                restored_count += 1
            except Exception as e:
                print(f"ERROR restoring {rel_key}: {e}")
        else:
            print(f"Warning: Backup tidak ditemukan untuk {rel_key}")

    print(f"Restore selesai. {restored_count} file dikembalikan ke original.")

def main():
    print("=== Witcher 3 Translation Mod Manager ===")
    print("1. Install Mod (Otomatis Backup)")
    print("2. Restore Original")
    print("3. Backup Only")
    print("0. Keluar")
    
    choice = input("\nPilih menu (0-3): ").strip()
    
    game_paths = load_game_paths()
    if not game_paths:
        print("Tidak ada path game yang ditemukan. Cek path-w3string.txt")
        return

    if choice == '1':
        install_mod(game_paths)
    elif choice == '2':
        restore_original(game_paths)
    elif choice == '3':
        backup_files(game_paths)
    elif choice == '0':
        print("Keluar.")
    else:
        print("Pilihan tidak valid.")

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nOperasi dibatalkan.")
    except Exception as e:
        print(f"\nTerjadi kesalahan tak terduga: {e}")

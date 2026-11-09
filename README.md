# CROSSGUARD — Cross-Protocol Network Security & Threat Intelligence Platform

Enterprise Security Operations Center (SOC) dashboard combining Network Intrusion Detection (NIDS), Security Information & Event Management (SIEM), AI-driven anomaly detection, cross-protocol correlation, and active threat prevention.

---

## Quick Start (Installation & Setup)

### Step 1: Extract the ZIP
Right-click `CrossGuard-SOC-Platform.zip` and choose **"Extract All..."** (or extract to your chosen folder, e.g. `C:\Users\Bhavyashree\Desktop\CrossGuard`).

### Step 2: Run Setup in Command Prompt (CMD)
1. Open **Command Prompt (`cmd`)**.
2. Navigate to your extracted folder:
   ```cmd
   cd C:\Users\Bhavyashree\Desktop\CrossGuard
   ```
3. Run the interactive setup wizard:
   ```cmd
   setup.bat
   ```
4. Follow the on-screen prompts:
   - Enter your **Email Address** (for alerts and OTP codes)
   - Enter your **User Name** (SOC Analyst name)
   - Set your **Master Password**
   - Set your **6-Digit Security PIN**
   - Choose your **Phone Passkey mode** (Fingerprint / Touch ID or Mobile PIN)
   - Select your **Security Question** and enter your secret answer
   - Press any key when prompted — the setup script creates your Desktop shortcut and closes!

---

## Launching & Accessing the System

Double-click the **`CrossGuard-SOC`** shortcut on your Windows Desktop!

Or launch manually from CMD:
```cmd
start_crossguard.bat
```

The launcher starts both the Python FastAPI backend on `http://localhost:8000` and the web dashboard on `http://localhost:8443`, and opens your default browser automatically.

---

## Authentication Rules (Google-Style Multi-Factor Gate)

### 1. First-Time Login
- Enter your **User Name** or Email.
- You must verify **AT LEAST TWO** authentication methods out of:
  - 🔑 **Master Password**
  - 🔢 **6-Digit Security PIN**
  - 📱 **Phone Passkey / Fingerprint**
  - 📩 **Email OTP Passcode**
  - ❓ **Security Question Clue**
- Once 2 factors are verified, the dashboard unlocks!

### 2. Subsequent Logins
- Enter your **User Name**.
- **ONLY ONE** authentication method is required!

### 3. Changing Credentials (Account Recovery Security Challenge)
- To update your PIN, Password, or Passkey:
- You must answer your **Security Question** AND verify a 2nd method (Password or PIN) before any changes are allowed.

---

## Active Threat Interception (> 25% Risk)

Whenever network traffic exhibits a threat risk score above **25%**:
1. **Desktop Alert**: Triggered with audio indicator and visual notification.
2. **Email Alert**: Dispatched to your configured email.
3. **Interactive Prevention Gate**: Traffic is paused in queue with two analyst choices:
   - **`[ ALLOW & CONTINUE ]`**: Forwards request to target.
   - **`[ BLOCK & DROP REQUEST ]`**: Immediately drops packet, adds origin IP to firewall drop table, and terminates the attack stream.

---

## System Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts.
- **Backend**: Python FastAPI REST service, Uvicorn, SQLite database (`backend/crossguard.db`).
- **REST Endpoints**:
  - `GET /api/stats`
  - `GET /api/events`
  - `GET /api/stories`
  - `DELETE /api/events`
  - Interactive Swagger Docs: `http://localhost:8000/docs`

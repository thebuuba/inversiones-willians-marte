use std::process::{Child, Command};

#[cfg(windows)]
use std::ffi::c_void;
#[cfg(windows)]
use std::os::windows::io::AsRawHandle;
#[cfg(windows)]
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
#[cfg(windows)]
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};

pub struct ProcessJobGuard {
    #[cfg(windows)]
    handle: Option<usize>,
}

impl ProcessJobGuard {
    pub fn new() -> Result<Self, String> {
        #[cfg(windows)]
        {
            unsafe {
                let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
                if job == Default::default() {
                    return Err(format!(
                        "No se pudo crear el Job Object: {}",
                        std::io::Error::last_os_error()
                    ));
                }

                let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;

                let ok = SetInformationJobObject(
                    job,
                    JobObjectExtendedLimitInformation,
                    &mut info as *mut _ as *mut c_void,
                    std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                );
                if ok == 0 {
                    CloseHandle(job);
                    return Err(format!(
                        "No se pudo configurar el Job Object: {}",
                        std::io::Error::last_os_error()
                    ));
                }

                Ok(Self {
                    handle: Some(job as usize),
                })
            }
        }

        #[cfg(not(windows))]
        {
            Ok(Self {})
        }
    }

    pub fn assign_child(&self, child: &Child) -> Result<(), String> {
        #[cfg(windows)]
        {
            let Some(handle) = self.handle else {
                return Ok(());
            };
            let ok = unsafe {
                AssignProcessToJobObject(handle as HANDLE, child.as_raw_handle() as HANDLE)
            };
            if ok == 0 {
                return Err(format!(
                    "No se pudo asignar el proceso al Job Object: {}",
                    std::io::Error::last_os_error()
                ));
            }
            Ok(())
        }

        #[cfg(not(windows))]
        {
            let _ = child;
            Ok(())
        }
    }
}

impl Drop for ProcessJobGuard {
    fn drop(&mut self) {
        #[cfg(windows)]
        {
            if let Some(handle) = self.handle.take() {
                unsafe {
                    CloseHandle(handle as HANDLE);
                }
            }
        }
    }
}

pub fn configure_background_command(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }

    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }

    #[cfg(not(any(windows, unix)))]
    {
        let _ = cmd;
    }
}

use crate::plugin_manager::{copy_dir_transactionally, is_safe_path_component};
use std::ffi::{OsStr, OsString};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct RuntimePaths {
    pub plugins_dir: PathBuf,
    pub shared_dir: PathBuf,
    user_data_dir: Option<PathBuf>,
    resource_dir: Option<PathBuf>,
    seed_plugins_dir: Option<PathBuf>,
    seed_shared_dir: Option<PathBuf>,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct SeedReport {
    pub seeded_plugins: Vec<String>,
    pub preserved_plugins: Vec<String>,
    pub plugin_conflicts: Vec<String>,
    pub seeded_shared: bool,
    pub preserved_shared: bool,
}

#[derive(Debug)]
pub(crate) struct InitializedRuntimePaths {
    pub plugins_dir: PathBuf,
    pub shared_dir: PathBuf,
    pub seed_report: SeedReport,
}

pub(crate) fn resolve_runtime_paths(
    debug: bool,
    repository_root: &Path,
    resource_dir: &Path,
    app_data_dir: &Path,
) -> RuntimePaths {
    if debug {
        return RuntimePaths {
            plugins_dir: repository_root.join("plugins"),
            shared_dir: repository_root.join("shared"),
            user_data_dir: None,
            resource_dir: None,
            seed_plugins_dir: None,
            seed_shared_dir: None,
        };
    }

    RuntimePaths {
        plugins_dir: app_data_dir.join("plugins"),
        shared_dir: app_data_dir.join("shared"),
        user_data_dir: Some(app_data_dir.to_path_buf()),
        resource_dir: Some(resource_dir.to_path_buf()),
        seed_plugins_dir: Some(resource_dir.join("plugins")),
        seed_shared_dir: Some(resource_dir.join("shared")),
    }
}

pub(crate) fn initialize_runtime_paths(
    paths: &RuntimePaths,
) -> Result<InitializedRuntimePaths, String> {
    initialize_runtime_paths_with(paths, &copy_dir_transactionally)
}

fn initialize_runtime_paths_with(
    paths: &RuntimePaths,
    copy_seed: &dyn Fn(&Path, &Path, &Path) -> Result<bool, String>,
) -> Result<InitializedRuntimePaths, String> {
    let (plugins_dir, shared_dir, seed_report) = match &paths.user_data_dir {
        None => {
            create_directory_tree(&paths.plugins_dir)?;
            create_directory_tree(&paths.shared_dir)?;
            (
                canonical_directory(&paths.plugins_dir, "plugin directory")?,
                canonical_directory(&paths.shared_dir, "shared directory")?,
                SeedReport::default(),
            )
        }
        Some(user_data_dir) => {
            let resource_dir = canonical_directory(
                paths
                    .resource_dir
                    .as_deref()
                    .ok_or_else(|| "Release layout has no resource directory".to_string())?,
                "bundled resource directory",
            )?;
            let seed_plugins_dir = canonical_directory(
                paths
                    .seed_plugins_dir
                    .as_deref()
                    .ok_or_else(|| "Release layout has no plugin seed".to_string())?,
                "bundled plugin seed",
            )?;
            let seed_shared_dir = canonical_directory(
                paths
                    .seed_shared_dir
                    .as_deref()
                    .ok_or_else(|| "Release layout has no shared seed".to_string())?,
                "bundled shared seed",
            )?;

            let plugins_candidate = resolve_future_path(&paths.plugins_dir)?;
            let shared_candidate = resolve_future_path(&paths.shared_dir)?;
            ensure_not_in_resources(&plugins_candidate, &resource_dir, "plugin")?;
            ensure_not_in_resources(&shared_candidate, &resource_dir, "shared")?;
            create_directory_tree(user_data_dir)?;
            let user_data_dir = canonical_directory(user_data_dir, "application data directory")?;
            let plugins_target = user_data_dir.join("plugins");
            let shared_target = user_data_dir.join("shared");
            ensure_not_in_resources(&plugins_target, &resource_dir, "plugin")?;
            ensure_not_in_resources(&shared_target, &resource_dir, "shared")?;
            ensure_disjoint(&plugins_target, &seed_plugins_dir, "plugin")?;
            ensure_disjoint(&plugins_target, &seed_shared_dir, "plugin")?;
            ensure_disjoint(&shared_target, &seed_plugins_dir, "shared")?;
            ensure_disjoint(&shared_target, &seed_shared_dir, "shared")?;

            ensure_real_directory(&plugins_target)?;
            let plugins_target = canonical_directory(&plugins_target, "plugin directory")?;
            ensure_within(&plugins_target, &user_data_dir, "plugin directory")?;
            ensure_not_in_resources(&plugins_target, &resource_dir, "plugin")?;
            ensure_disjoint(&plugins_target, &seed_plugins_dir, "plugin")?;
            ensure_disjoint(&plugins_target, &seed_shared_dir, "plugin")?;

            let mut report = seed_missing_plugins(
                &seed_plugins_dir,
                &plugins_target,
                &user_data_dir,
                copy_seed,
            )?;
            match fs::symlink_metadata(&shared_target) {
                Ok(metadata) if metadata.file_type().is_dir() => {
                    report.preserved_shared = true;
                }
                Ok(_) => {
                    return Err(format!(
                        "Shared data path exists but is not a regular directory: {}",
                        shared_target.display()
                    ));
                }
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                    if copy_seed(&seed_shared_dir, &shared_target, &user_data_dir)? {
                        report.seeded_shared = true;
                    } else {
                        match fs::symlink_metadata(&shared_target) {
                            Ok(metadata) if metadata.file_type().is_dir() => {
                                report.preserved_shared = true;
                            }
                            Ok(_) => {
                                return Err(format!(
                                    "Shared data path exists but is not a regular directory: {}",
                                    shared_target.display()
                                ));
                            }
                            Err(error) => {
                                return Err(format!(
                                    "Cannot inspect shared data path {}: {error}",
                                    shared_target.display()
                                ));
                            }
                        }
                    }
                }
                Err(error) => {
                    return Err(format!(
                        "Cannot inspect shared data path {}: {error}",
                        shared_target.display()
                    ));
                }
            }

            let shared_target = canonical_directory(&shared_target, "shared directory")?;
            ensure_within(&shared_target, &user_data_dir, "shared directory")?;
            ensure_not_in_resources(&shared_target, &resource_dir, "shared")?;
            ensure_disjoint(&shared_target, &seed_plugins_dir, "shared")?;
            ensure_disjoint(&shared_target, &seed_shared_dir, "shared")?;
            (plugins_target, shared_target, report)
        }
    };

    Ok(InitializedRuntimePaths {
        plugins_dir,
        shared_dir,
        seed_report,
    })
}

fn seed_missing_plugins(
    seed_root: &Path,
    plugins_target: &Path,
    staging_parent: &Path,
    copy_seed: &dyn Fn(&Path, &Path, &Path) -> Result<bool, String>,
) -> Result<SeedReport, String> {
    let mut report = SeedReport::default();
    let mut entries = fs::read_dir(seed_root)
        .map_err(|error| {
            format!(
                "Cannot read bundled plugins {}: {error}",
                seed_root.display()
            )
        })?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| {
            format!(
                "Cannot read bundled plugins {}: {error}",
                seed_root.display()
            )
        })?;
    entries.sort_by_key(|entry| entry.file_name());

    for entry in entries {
        let source = entry.path();
        let file_type = entry.file_type().map_err(|error| {
            format!(
                "Cannot inspect bundled plugin {}: {error}",
                source.display()
            )
        })?;
        if file_type.is_symlink() {
            return Err(format!(
                "Bundled plugin seed cannot be a symlink: {}",
                source.display()
            ));
        }
        if !file_type.is_dir() {
            continue;
        }

        let manifest = source.join("manifest.json");
        match fs::symlink_metadata(&manifest) {
            Ok(metadata) if metadata.file_type().is_file() => {}
            Ok(_) => {
                return Err(format!(
                    "Bundled plugin manifest must be a regular file: {}",
                    manifest.display()
                ));
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => {
                return Err(format!(
                    "Cannot inspect bundled manifest {}: {error}",
                    manifest.display()
                ));
            }
        }

        let name = entry.file_name().into_string().map_err(|_| {
            format!(
                "Bundled plugin directory name is not valid UTF-8: {}",
                source.display()
            )
        })?;
        if !is_safe_path_component(&name) {
            return Err(format!("Invalid bundled plugin directory name: {name}"));
        }
        let destination = plugins_target.join(&name);
        match fs::symlink_metadata(&destination) {
            Ok(metadata) if metadata.file_type().is_dir() => {
                report.preserved_plugins.push(name);
            }
            Ok(_) => report.plugin_conflicts.push(name),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                if copy_seed(&source, &destination, staging_parent)? {
                    report.seeded_plugins.push(name);
                } else {
                    match fs::symlink_metadata(&destination) {
                        Ok(metadata) if metadata.file_type().is_dir() => {
                            report.preserved_plugins.push(name);
                        }
                        Ok(_) => report.plugin_conflicts.push(name),
                        Err(error) => {
                            return Err(format!(
                                "Cannot inspect plugin destination {}: {error}",
                                destination.display()
                            ));
                        }
                    }
                }
            }
            Err(error) => {
                return Err(format!(
                    "Cannot inspect plugin destination {}: {error}",
                    destination.display()
                ));
            }
        }
    }

    Ok(report)
}

fn create_directory_tree(path: &Path) -> Result<(), String> {
    fs::create_dir_all(path)
        .map_err(|error| format!("Cannot create directory {}: {error}", path.display()))
}

fn ensure_real_directory(path: &Path) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_dir() => Ok(()),
        Ok(_) => Err(format!(
            "Expected a non-symlink directory at {}",
            path.display()
        )),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => match fs::create_dir(path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
                ensure_real_directory(path)
            }
            Err(error) => Err(format!(
                "Cannot create directory {}: {error}",
                path.display()
            )),
        },
        Err(error) => Err(format!(
            "Cannot inspect directory {}: {error}",
            path.display()
        )),
    }
}

fn canonical_directory(path: &Path, description: &str) -> Result<PathBuf, String> {
    let resolved = path
        .canonicalize()
        .map_err(|error| format!("Cannot resolve {description} {}: {error}", path.display()))?;
    if !resolved.is_dir() {
        return Err(format!(
            "{description} is not a directory: {}",
            path.display()
        ));
    }
    Ok(resolved)
}

fn ensure_within(path: &Path, root: &Path, description: &str) -> Result<(), String> {
    if !path.starts_with(root) {
        return Err(format!(
            "{description} must stay within {}: {}",
            root.display(),
            path.display()
        ));
    }
    Ok(())
}

fn ensure_disjoint(path: &Path, resource: &Path, description: &str) -> Result<(), String> {
    if path.starts_with(resource) || resource.starts_with(path) {
        return Err(format!(
            "Writable {description} directory overlaps bundled resources: {}",
            path.display()
        ));
    }
    Ok(())
}

fn ensure_not_in_resources(path: &Path, resources: &Path, description: &str) -> Result<(), String> {
    if path.starts_with(resources) {
        return Err(format!(
            "Writable {description} directory must not be inside bundled resources: {}",
            path.display()
        ));
    }
    Ok(())
}

fn resolve_future_path(path: &Path) -> Result<PathBuf, String> {
    let mut existing = path;
    let mut missing = Vec::<OsString>::new();
    loop {
        match fs::symlink_metadata(existing) {
            Ok(_) => {
                let mut resolved = existing.canonicalize().map_err(|error| {
                    format!(
                        "Cannot resolve directory ancestor {}: {error}",
                        existing.display()
                    )
                })?;
                for component in missing.into_iter().rev() {
                    if component == OsStr::new("..") {
                        resolved.pop();
                    } else if component != OsStr::new(".") {
                        resolved.push(component);
                    }
                }
                return Ok(resolved);
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                let component = existing.file_name().ok_or_else(|| {
                    format!("Cannot resolve future directory path: {}", path.display())
                })?;
                missing.push(component.to_os_string());
                existing = existing.parent().ok_or_else(|| {
                    format!("Cannot resolve future directory path: {}", path.display())
                })?;
            }
            Err(error) => {
                return Err(format!(
                    "Cannot inspect future directory path {}: {error}",
                    existing.display()
                ));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    struct TestRoot(PathBuf);

    impl TestRoot {
        fn new() -> Self {
            let path =
                std::env::temp_dir().join(format!("omni_runtime_paths_{}", uuid::Uuid::new_v4()));
            fs::create_dir_all(&path).expect("create test root");
            Self(path)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TestRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn write_plugin(root: &Path, name: &str) -> PathBuf {
        let plugin = root.join(name);
        fs::create_dir_all(&plugin).expect("create seed plugin");
        fs::write(
            plugin.join("manifest.json"),
            format!(r#"{{"name":"{name}","version":"0.1.0","entrypoint":"main.py"}}"#),
        )
        .expect("write seed manifest");
        fs::write(plugin.join("main.py"), "print('seed')\n").expect("write seed entrypoint");
        plugin
    }

    fn release_paths(root: &Path) -> RuntimePaths {
        resolve_runtime_paths(
            false,
            &root.join("checkout"),
            &root.join("resources"),
            &root.join("user-data"),
        )
    }

    fn create_resource_seeds(root: &Path, plugin_names: &[&str]) -> (PathBuf, PathBuf) {
        let resources = root.join("resources");
        let plugins = resources.join("plugins");
        let shared = resources.join("shared");
        fs::create_dir_all(&plugins).expect("create plugin seeds");
        fs::create_dir_all(shared.join("omni_sdk")).expect("create shared seed");
        fs::write(shared.join("omni_sdk/__init__.py"), "# packaged SDK\n")
            .expect("write shared seed");
        for name in plugin_names {
            write_plugin(&plugins, name);
        }
        (plugins, shared)
    }

    #[test]
    fn debug_uses_repository_paths_without_resource_seeding() {
        let root = TestRoot::new();
        let paths = resolve_runtime_paths(
            true,
            &root.path().join("checkout"),
            &root.path().join("resources"),
            &root.path().join("user-data"),
        );

        assert_eq!(paths.plugins_dir, root.path().join("checkout/plugins"));
        assert_eq!(paths.shared_dir, root.path().join("checkout/shared"));
        assert!(paths.seed_plugins_dir.is_none());
        assert!(paths.seed_shared_dir.is_none());
    }

    #[test]
    fn release_uses_user_data_for_writes_and_resource_paths_only_as_seeds() {
        let root = TestRoot::new();
        let paths = release_paths(root.path());

        assert_eq!(paths.plugins_dir, root.path().join("user-data/plugins"));
        assert_eq!(paths.shared_dir, root.path().join("user-data/shared"));
        assert_eq!(
            paths.seed_plugins_dir.as_deref(),
            Some(root.path().join("resources/plugins").as_path())
        );
        assert_eq!(
            paths.seed_shared_dir.as_deref(),
            Some(root.path().join("resources/shared").as_path())
        );
        assert!(!paths.plugins_dir.starts_with(root.path().join("resources")));
        assert!(!paths.shared_dir.starts_with(root.path().join("resources")));
    }

    #[test]
    fn release_refuses_writable_paths_inside_resources_before_creating_them() {
        let root = TestRoot::new();
        create_resource_seeds(root.path(), &["hello_world"]);
        let resource_dir = root.path().join("resources");
        let user_data_dir = resource_dir.join("accidental-user-data");
        let paths = resolve_runtime_paths(
            false,
            &root.path().join("checkout"),
            &resource_dir,
            &user_data_dir,
        );

        let error = initialize_runtime_paths(&paths).expect_err("resource writes are forbidden");

        assert!(error.contains("must not be inside bundled resources"));
        assert!(!user_data_dir.exists());
    }

    #[test]
    fn first_release_seed_copies_plugins_and_shared_to_writable_user_data() {
        let root = TestRoot::new();
        let (seed_plugins, seed_shared) = create_resource_seeds(root.path(), &["hello_world"]);
        let original_manifest = fs::read(seed_plugins.join("hello_world/manifest.json"))
            .expect("read resource manifest");
        let original_sdk =
            fs::read(seed_shared.join("omni_sdk/__init__.py")).expect("read resource SDK");

        let initialized = initialize_runtime_paths(&release_paths(root.path()))
            .expect("initialize release paths");

        assert_eq!(
            fs::read(initialized.plugins_dir.join("hello_world/main.py"))
                .expect("read copied plugin"),
            b"print('seed')\n"
        );
        assert_eq!(
            fs::read(initialized.shared_dir.join("omni_sdk/__init__.py")).expect("read copied SDK"),
            b"# packaged SDK\n"
        );
        assert_eq!(initialized.seed_report.seeded_plugins, ["hello_world"]);
        assert!(initialized.seed_report.seeded_shared);
        assert_eq!(
            fs::read(seed_plugins.join("hello_world/manifest.json"))
                .expect("read resource manifest after seed"),
            original_manifest
        );
        assert_eq!(
            fs::read(seed_shared.join("omni_sdk/__init__.py"))
                .expect("read resource SDK after seed"),
            original_sdk
        );
    }

    #[test]
    fn existing_plugins_shared_data_and_file_conflicts_are_never_overwritten() {
        let root = TestRoot::new();
        let (seed_plugins, _) = create_resource_seeds(root.path(), &["preserved", "blocked"]);
        let user_data = root.path().join("user-data");
        let user_plugins = user_data.join("plugins");
        fs::create_dir_all(user_plugins.join("preserved")).expect("create existing plugin");
        fs::write(user_plugins.join("preserved/user-change.txt"), "keep me")
            .expect("write existing user change");
        fs::write(user_plugins.join("blocked"), "not a plugin directory")
            .expect("write file conflict");
        fs::create_dir_all(user_data.join("shared")).expect("create existing shared directory");
        fs::write(user_data.join("shared/custom.py"), "custom = True\n")
            .expect("write custom shared module");

        let initialized = initialize_runtime_paths(&release_paths(root.path()))
            .expect("initialize release paths");

        assert_eq!(
            fs::read(user_plugins.join("preserved/user-change.txt"))
                .expect("read preserved plugin data"),
            b"keep me"
        );
        assert!(!user_plugins.join("preserved/main.py").exists());
        assert_eq!(
            fs::read(user_plugins.join("blocked")).expect("read file conflict"),
            b"not a plugin directory"
        );
        assert!(!user_data.join("shared/omni_sdk").exists());
        assert!(initialized
            .seed_report
            .preserved_plugins
            .contains(&"preserved".to_string()));
        assert!(initialized
            .seed_report
            .plugin_conflicts
            .contains(&"blocked".to_string()));
        assert!(initialized.seed_report.preserved_shared);
        assert!(!initialized.seed_report.seeded_shared);
        assert!(seed_plugins.join("preserved/main.py").is_file());
    }

    #[test]
    fn failed_plugin_or_shared_seed_keeps_final_paths_clean_and_can_retry() {
        for failing_target in ["hello_world", "shared"] {
            let root = TestRoot::new();
            create_resource_seeds(root.path(), &["hello_world"]);
            let user_data = root.path().join("user-data");
            let user_plugin = user_data.join("plugins/customized");
            fs::create_dir_all(&user_plugin).expect("create user plugin");
            fs::write(user_plugin.join("user-data.txt"), "preserve this")
                .expect("write user plugin data");

            let failed_once = std::cell::Cell::new(false);
            let copy_seed = |source: &Path, destination: &Path, staging_parent: &Path| {
                if destination.file_name().and_then(OsStr::to_str) == Some(failing_target)
                    && !failed_once.replace(true)
                {
                    crate::plugin_manager::copy_dir_transactionally_with_for_test(
                        source,
                        destination,
                        staging_parent,
                        |_, staging| {
                            fs::write(staging.join("partial-copy.txt"), "partial")
                                .map_err(|error| error.to_string())?;
                            Err("simulated seed copy failure".to_string())
                        },
                    )
                } else {
                    copy_dir_transactionally(source, destination, staging_parent)
                }
            };

            let error = initialize_runtime_paths_with(&release_paths(root.path()), &copy_seed)
                .expect_err("injected seed copy failure");
            assert!(error.contains("simulated seed copy failure"));
            let failed_destination = if failing_target == "shared" {
                user_data.join("shared")
            } else {
                user_data.join("plugins/hello_world")
            };
            assert!(!failed_destination.exists());
            assert_eq!(
                fs::read(user_plugin.join("user-data.txt")).expect("read preserved user data"),
                b"preserve this"
            );
            assert!(!fs::read_dir(&user_data)
                .expect("read user data directory")
                .filter_map(Result::ok)
                .any(|entry| entry
                    .file_name()
                    .to_string_lossy()
                    .starts_with(".omni-seed-")));

            let initialized = initialize_runtime_paths(&release_paths(root.path()))
                .expect("retry seed on next initialization");
            assert!(initialized
                .plugins_dir
                .join("hello_world/main.py")
                .is_file());
            assert!(initialized
                .shared_dir
                .join("omni_sdk/__init__.py")
                .is_file());
            assert_eq!(
                fs::read(user_plugin.join("user-data.txt")).expect("read user data after retry"),
                b"preserve this"
            );
        }
    }

    #[test]
    fn failed_user_data_directory_creation_is_reported_without_touching_resources() {
        let root = TestRoot::new();
        let (seed_plugins, _) = create_resource_seeds(root.path(), &["hello_world"]);
        let user_data_file = root.path().join("user-data");
        fs::write(&user_data_file, "existing file").expect("create blocking file");
        let paths = resolve_runtime_paths(
            false,
            &root.path().join("checkout"),
            &root.path().join("resources"),
            &user_data_file,
        );
        let original = fs::read(seed_plugins.join("hello_world/main.py")).expect("read seed");

        let error = initialize_runtime_paths(&paths).expect_err("file blocks data directory");

        assert!(!error.is_empty(), "initialization errors must be surfaced");
        assert_eq!(
            fs::read(&user_data_file).expect("read blocking file"),
            b"existing file"
        );
        assert_eq!(
            fs::read(seed_plugins.join("hello_world/main.py")).expect("read seed after error"),
            original
        );
    }
}


const $ = id => document.getElementById(id);

const STORAGE_KEY = 'weather-lab4-v1';

let cities = [];
let activeId = null;
let selectedCity = null;

let searchTimer;
let searchController;
let searchVersion = 0;

let weatherController;
let weatherVersion = 0;


// Восстановление сохранённых городов

function restore() {
    try {
        const saved = JSON.parse(
            localStorage.getItem(STORAGE_KEY)
        );

        if (saved && Array.isArray(saved.cities)) {
            cities = saved.cities.filter(c =>
                c &&
                typeof c.id === 'string' &&
                typeof c.name === 'string' &&
                Number.isFinite(c.latitude) &&
                Number.isFinite(c.longitude)
            );

            activeId = cities.some(c => c.id === saved.activeId)
                ? saved.activeId
                : cities[0]?.id || null;
        }
    } catch (error) {
        console.warn('Не удалось восстановить города', error);
    }
}


// Сохранение городов

function save() {
    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ cities, activeId })
        );
    } catch (error) {
        console.warn('Не удалось сохранить города', error);
    }
}


// Отображение списка городов

function renderCities() {
    $('cities').replaceChildren();

    for (const city of cities) {
        const button = document.createElement('button');

        button.className = 'city-button';
        button.type = 'button';
        button.textContent = city.name;

        button.setAttribute(
            'aria-pressed',
            String(city.id === activeId)
        );

        button.addEventListener('click', () => {
            activate(city.id);
        });

        $('cities').append(button);
    }

    $('refresh').disabled = !activeId;
}


// Переключение между городами

function activate(id) {
    activeId = id;

    save();
    renderCities();
    loadWeather();
}


// Добавление города

function addCity(city) {
    const existing = cities.find(c => c.id === city.id);

    if (existing) {
        Object.assign(existing, city);
    } else {
        cities.push(city);
    }

    activate(city.id);
}


// Получение геолокации

function locate() {
    $('location-message').textContent =
        'Запрашиваем доступ к геолокации…';

    $('locate').disabled = true;

    function fail() {
        $('location-message').textContent =
            'Геолокация недоступна. Введите город вручную.';

        $('locate').disabled = false;
    }

    if (!navigator.geolocation || !window.isSecureContext) {
        fail();
        return;
    }

    navigator.geolocation.getCurrentPosition(
        position => {
            $('location-message').textContent = '';
            $('locate').disabled = false;

            addCity({
                id: 'geo',
                name: 'Текущее местоположение',
                latitude: position.coords.latitude,
                longitude: position.coords.longitude
            });
        },

        fail,

        {
            timeout: 10000,
            maximumAge: 0,
            enableHighAccuracy: false
        }
    );
}


// Скрытие выпадающего списка

function hideSuggestions() {
    $('suggestions').replaceChildren();
    $('suggestions').hidden = true;
}


// Формирование названия города

function cityLabel(city) {
    return [
        ...new Set(
            [city.name, city.admin1, city.country]
                .filter(Boolean)
        )
    ].join(', ');
}


// Выбор города из списка

function chooseCity(city) {
    selectedCity = {
        id: String(city.id),
        name: cityLabel(city),
        latitude: city.latitude,
        longitude: city.longitude
    };

    $('city-input').value = selectedCity.name;
    $('city-error').textContent = '';

    hideSuggestions();
}


// Поиск городов через API

async function searchCities(query, version) {
    searchController = new AbortController();

    $('city-error').textContent = 'Идёт поиск…';

    try {
        const params = new URLSearchParams({
            name: query,
            count: '10',
            language: 'ru',
            format: 'json'
        });

        const response = await fetch(
            'https://geocoding-api.open-meteo.com/v1/search?' + params,
            {
                signal: searchController.signal,
                cache: 'no-store'
            }
        );

        if (!response.ok) {
            throw new Error('HTTP ' + response.status);
        }

        const data = await response.json();

        if (version !== searchVersion) {
            return;
        }

        const results = (data.results || []).filter(c =>
            Number.isFinite(c.latitude) &&
            Number.isFinite(c.longitude) &&
            c.feature_code?.startsWith('PPL')
        );

        if (!results.length) {
            $('city-error').textContent =
                'Город не найден. Проверьте название.';

            return;
        }

        $('city-error').textContent = '';

        for (const city of results) {
            const li = document.createElement('li');
            const button = document.createElement('button');

            button.type = 'button';
            button.textContent = cityLabel(city);

            button.addEventListener('click', () => {
                chooseCity(city);
            });

            li.append(button);

            $('suggestions').append(li);
        }

        $('suggestions').hidden = false;

    } catch (error) {
        if (
            error.name !== 'AbortError' &&
            version === searchVersion
        ) {
            $('city-error').textContent =
                'Не удалось найти города. Проверьте подключение.';
        }
    }
}


// Обработка ввода названия города

$('city-input').addEventListener('input', () => {
    selectedCity = null;

    clearTimeout(searchTimer);
    searchController?.abort();

    const version = ++searchVersion;

    hideSuggestions();

    $('city-error').textContent = '';

    const query = $('city-input').value.trim();

    if (query.length < 2) {
        return;
    }

    searchTimer = setTimeout(() => {
        searchCities(query, version);
    }, 350);
});


// Обработка кнопки добавления

$('city-form').addEventListener('submit', event => {
    event.preventDefault();

    if (!selectedCity) {
        $('city-error').textContent =
            'Выберите город из выпадающего списка.';

        return;
    }

    addCity(selectedCity);

    $('city-input').value = '';
    selectedCity = null;
    $('city-error').textContent = '';

    hideSuggestions();
});


// Расшифровка погодных кодов

function condition(code) {
    if (code === 0) {
        return 'Ясно';
    }

    if ([1, 2].includes(code)) {
        return 'Переменная облачность';
    }

    if (code === 3) {
        return 'Пасмурно';
    }

    if ([45, 48].includes(code)) {
        return 'Туман';
    }

    if ([51, 53, 55, 56, 57].includes(code)) {
        return 'Морось';
    }

    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
        return 'Дождь';
    }

    if ([71, 73, 75, 77, 85, 86].includes(code)) {
        return 'Снег';
    }

    if ([95, 96, 99].includes(code)) {
        return 'Гроза';
    }

    return 'Нет данных';
}


// Рисованные иконки погоды

function drawWeatherIcon(code) {

    const sun = `
        <g stroke="#cf8960"
           stroke-width="2.5"
           stroke-linecap="round">

            <path d="M68 8v9M68 65v9
                     M35 41h9m48 0h9
                     M45 18l7 7m32 32 7 7
                     M45 64l7-7m32-32 7-7"/>

            <circle cx="68" cy="41"
                    r="23" fill="#ffe0a2"/>

            <path d="M61 45q7 8 14 0"
                  fill="none"/>

            <circle cx="59" cy="38"
                    r="1.5" fill="#9c5e52"/>

            <circle cx="77" cy="38"
                    r="1.5" fill="#9c5e52"/>
        </g>
    `;

    const cloud = `
        <path
            d="M31 88C9 88 8 57 29 53
               c1-26 40-30 50-8
               26-6 39 13 29 31
               -4 8-11 12-21 12Z"

            fill="#fffafa"
            stroke="#b86e8b"
            stroke-width="2.5"
            stroke-linejoin="round"
        />

        <g fill="#a25a76">
            <circle cx="48" cy="69" r="2.4"/>
            <circle cx="77" cy="69" r="2.4"/>
        </g>

        <path d="M58 73q5 6 10 0"
              fill="none"
              stroke="#a25a76"
              stroke-width="2"
              stroke-linecap="round"/>

        <g fill="#f0acc1">
            <ellipse cx="39" cy="76" rx="5" ry="3"/>
            <ellipse cx="86" cy="76" rx="5" ry="3"/>
        </g>
    `;

    const rain = `
        <path d="M39 98l-5 10
                 m28-10-5 10
                 m28-10-5 10"

              stroke="#a38bad"
              stroke-width="3"
              stroke-linecap="round"/>
    `;

    const snow = `
        <g stroke="#a38bad"
           stroke-width="2"
           stroke-linecap="round">

            <path d="M37 95v14
                     m-6-10 12 6
                     m-12 0 12-6

                     M64 99v14
                     m-6-10 12 6
                     m-12 0 12-6

                     M90 95v14
                     m-6-10 12 6
                     m-12 0 12-6"/>
        </g>
    `;

    let art = cloud;

    if (code === 0) {
        art = `
            <g transform="translate(-18 -7) scale(1.35)">
                ${sun}
            </g>
        `;
    }

    else if ([1, 2].includes(code)) {
        art = sun + cloud;
    }

    else if ([45, 48].includes(code)) {
        art = cloud + `
            <path d="M24 99h75m-60 9h43"
                  stroke="#b894b1"
                  stroke-width="3"
                  stroke-linecap="round"/>
        `;
    }

    else if (
        [51, 53, 55, 56, 57, 61, 63,
         65, 66, 67, 80, 81, 82].includes(code)
    ) {
        art = cloud + rain;
    }

    else if (
        [71, 73, 75, 77, 85, 86].includes(code)
    ) {
        art = cloud + snow;
    }

    else if ([95, 96, 99].includes(code)) {
        art = cloud + `
            <path d="M65 90l-12 17h12
                     l-6 13 21-23H68l5-7"

                  fill="#f6ca7d"
                  stroke="#bd8354"
                  stroke-width="1.6"/>
        `;
    }

    return `
        <svg viewBox="0 0 124 124"
             xmlns="http://www.w3.org/2000/svg"
             aria-hidden="true">

            ${art}

        </svg>
    `;
}


// Форматирование температуры

function degrees(value) {
    return Number.isFinite(value)
        ? `${Math.round(value)}°`
        : '—';
}


// Форматирование остальных величин

function measure(value, unit) {
    return Number.isFinite(value)
        ? `${Math.round(value)} ${unit}`
        : '—';
}


// Отображение состояния загрузки

function setStatus(message, isError = false) {
    $('status').textContent = message;
    $('status').hidden = !message;

    $('status').classList.toggle(
        'is-error',
        isError
    );
}


// Получение прогноза погоды

async function loadWeather() {
    const city = cities.find(c => c.id === activeId);

    if (!city) {
        return;
    }

    weatherController?.abort();

    weatherController = new AbortController();

    const version = ++weatherVersion;

    $('weather-content').hidden = true;
    $('updated').textContent = '';

    setStatus('Загрузка прогноза: ' + city.name + '…');

    try {
        const params = new URLSearchParams({
            latitude: city.latitude,
            longitude: city.longitude,

            current:
                'temperature_2m,' +
                'relative_humidity_2m,' +
                'apparent_temperature,' +
                'weather_code,' +
                'wind_speed_10m',

            daily:
                'weather_code,' +
                'temperature_2m_max,' +
                'temperature_2m_min,' +
                'precipitation_probability_max',

            timezone: 'auto',
            forecast_days: '3'
        });

        const response = await fetch(
            'https://api.open-meteo.com/v1/forecast?' + params,

            {
                signal: weatherController.signal,
                cache: 'no-store'
            }
        );

        if (!response.ok) {
            throw new Error('HTTP ' + response.status);
        }

        const data = await response.json();

        if (version !== weatherVersion) {
            return;
        }

        if (
            !data.current ||
            !data.daily ||
            !data.daily.time ||
            data.daily.time.length < 3
        ) {
            throw new Error('Неполные данные');
        }

        renderWeather(city, data);

        setStatus('');

        $('updated').textContent =
            'Обновлено: ' +
            new Date().toLocaleTimeString('ru-RU');

        $('weather-content').hidden = false;

    } catch (error) {
        if (
            error.name !== 'AbortError' &&
            version === weatherVersion
        ) {
            setStatus(
                'Не удалось загрузить прогноз. ' +
                'Проверьте интернет и нажмите «Обновить».',
                true
            );
        }
    }
}


// Отображение текущей погоды

function renderWeather(city, data) {
    const current = data.current;

    $('place').textContent = city.name;

    $('temperature').textContent =
        degrees(current.temperature_2m);

    $('condition').textContent =
        condition(current.weather_code);

    $('weather-icon').innerHTML =
        drawWeatherIcon(current.weather_code);

    $('feels').textContent =
        degrees(current.apparent_temperature);

    $('humidity').textContent =
        measure(current.relative_humidity_2m, '%');

    $('wind').textContent =
        measure(current.wind_speed_10m, 'км/ч');

    $('forecast').replaceChildren();

    const daily = data.daily;

    const labels = [
        'Сегодня',
        'Завтра',
        'Послезавтра'
    ];

    labels.forEach((label, index) => {
        const day = document.createElement('article');

        day.className = 'day';

        const date = new Date(
            daily.time[index] + 'T12:00:00'
        );

        const dateLabel = date.toLocaleDateString(
            'ru-RU',
            {
                day: 'numeric',
                month: 'long'
            }
        );

        const heading = document.createElement('h3');
        heading.textContent = label;

        const dateEl = document.createElement('p');
        dateEl.className = 'muted';
        dateEl.textContent = dateLabel;

        const iconEl = document.createElement('div');
        iconEl.className = 'icon';

        iconEl.innerHTML =
            drawWeatherIcon(daily.weather_code[index]);

        iconEl.setAttribute('aria-hidden', 'true');

        const temps = document.createElement('p');
        temps.className = 'temps';

        temps.textContent =
            degrees(daily.temperature_2m_max[index]) +
            ' / ' +
            degrees(daily.temperature_2m_min[index]);

        const desc = document.createElement('p');

        desc.textContent =
            condition(daily.weather_code[index]);

        const rain = document.createElement('p');

        rain.className = 'muted';

        rain.textContent =
            'Осадки: ' +
            measure(
                daily.precipitation_probability_max[index],
                '%'
            );

        day.append(
            heading,
            dateEl,
            iconEl,
            temps,
            desc,
            rain
        );

        $('forecast').append(day);
    });
}


// Обработчики кнопок

$('refresh').addEventListener('click', loadWeather);

$('locate').addEventListener('click', locate);


// Запуск приложения

restore();

renderCities();

if (activeId) {
    loadWeather();
} else {
    locate();
}
